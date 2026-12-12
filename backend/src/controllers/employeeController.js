const User = require('../models/User');
const Employee = require('../models/Employee');
const OnboardingTask = require('../models/OnboardingTask');
const OnboardingTemplate = require('../models/OnboardingTemplate');
const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/response');
const { calculateCompletionStats, syncEmployeeOnboardingStatus } = require('../services/progressService');
const { createNotification } = require('../services/notificationService');
const { logActivity } = require('../services/activityService');

const createEmployee = asyncHandler(async (req, res) => {
  const {
    fullName,
    email,
    password,
    employeeId,
    department,
    jobRole,
    joiningDate,
    assignedHrManager,
    onboardingStatus,
    phone,
    location,
    templateId,
  } = req.body;

  const orgId = req.user.organizationId;

  const existingEmail = await User.findOne({ email });
  if (existingEmail) {
    throw new AppError('An account with this email already exists.', 409);
  }

  const existingEmpId = await Employee.findOne({ employeeId });
  if (existingEmpId) {
    throw new AppError('An employee with this Employee ID already exists.', 409);
  }

  const user = await User.create({
    name: fullName,
    email,
    passwordHash: password,
    role: 'employee',
    organizationId: orgId,
  });

  let employee;
  try {
    employee = await Employee.create({
      userId: user._id,
      employeeId,
      fullName,
      email,
      department,
      jobRole,
      joiningDate: new Date(joiningDate),
      assignedHrManager: assignedHrManager || req.user._id,
      onboardingStatus: onboardingStatus || 'not_started',
      organizationId: orgId,
      phone: phone || '',
      location: location || '',
    });
  } catch (err) {
    await User.findByIdAndDelete(user._id);
    throw err;
  }

  if (templateId) {
    const template = await OnboardingTemplate.findOne({ _id: templateId, organizationId: orgId });
    if (template && template.tasks.length > 0) {
      const baseDate = new Date(joiningDate);
      const tasksToCreate = template.tasks.map((t) => {
        const dueDate = new Date(baseDate.getTime() + (t.relativeDueDays || 7) * 24 * 60 * 60 * 1000);
        return {
          title: t.title,
          description: t.description,
          employeeId: employee._id,
          assignedBy: req.user._id,
          templateId: template._id,
          category: t.category,
          priority: t.priority,
          status: 'pending',
          dueDate,
          organizationId: orgId,
        };
      });
      await OnboardingTask.insertMany(tasksToCreate);
      await createNotification({
        recipientUserId: user._id,
        type: 'task_assigned',
        title: 'Onboarding Checklist Assigned',
        message: `${tasksToCreate.length} onboarding tasks from "${template.name}" have been assigned to you.`,
        relatedEmployeeId: employee._id,
        organizationId: orgId,
      });
      await syncEmployeeOnboardingStatus(employee._id);
    }
  }

  await logActivity({
    actorUser: req.user,
    action: 'employee_created',
    entityType: 'Employee',
    entityId: employee._id,
    description: `Created employee ${employee.fullName} (${employee.employeeId}) in ${employee.department}`,
  });

  const tasks = await OnboardingTask.find({ employeeId: employee._id });
  const progress = calculateCompletionStats(tasks);

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Employee created successfully',
    data: { employee, progress },
  });
});

const listEmployees = asyncHandler(async (req, res) => {
  const { search, department, onboardingStatus, includeInactive, page = 1, limit = 20 } = req.query;
  const orgId = req.user.organizationId;

  const filter = { organizationId: orgId };
  if (includeInactive !== 'true') {
    filter.isActive = true;
  }
  if (department && department !== 'all') {
    filter.department = department;
  }
  if (onboardingStatus) {
    filter.onboardingStatus = onboardingStatus;
  }
  if (search) {
    const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ fullName: regex }, { email: regex }, { employeeId: regex }, { jobRole: regex }];
  }

  const skip = (page - 1) * limit;
  const [employees, total] = await Promise.all([
    Employee.find(filter)
      .populate('assignedHrManager', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Employee.countDocuments(filter),
  ]);

  const employeeIds = employees.map((e) => e._id);
  const tasks = await OnboardingTask.find({ employeeId: { $in: employeeIds } }).select(
    'employeeId status dueDate'
  );

  const tasksByEmployee = new Map();
  for (const t of tasks) {
    const key = t.employeeId.toString();
    if (!tasksByEmployee.has(key)) tasksByEmployee.set(key, []);
    tasksByEmployee.get(key).push(t);
  }

  const enriched = employees.map((emp) => {
    const empTasks = tasksByEmployee.get(emp._id.toString()) || [];
    const progress = calculateCompletionStats(empTasks);
    return {
      ...emp.toObject(),
      progress,
    };
  });

  return sendSuccess(res, {
    message: 'Employees retrieved successfully',
    data: enriched,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

const getEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findOne({
    _id: req.params.id,
    organizationId: req.user.organizationId,
  }).populate('assignedHrManager', 'name email');

  if (!employee) {
    throw new AppError('Employee not found.', 404);
  }

  if (req.user.role !== 'admin' && employee.userId.toString() !== req.user._id.toString()) {
    throw new AppError('You are not authorized to view this employee record.', 403);
  }

  const tasks = await OnboardingTask.find({ employeeId: employee._id })
    .populate('assignedBy', 'name email')
    .sort({ dueDate: 1 });
  const progress = calculateCompletionStats(tasks);

  return sendSuccess(res, {
    message: 'Employee details retrieved',
    data: {
      employee,
      progress,
      tasks,
    },
  });
});

const updateEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findOne({
    _id: req.params.id,
    organizationId: req.user.organizationId,
  });

  if (!employee) {
    throw new AppError('Employee not found.', 404);
  }

  const updates = req.body;
  const userUpdates = {};

  if (updates.email && updates.email !== employee.email) {
    const emailTaken = await User.findOne({ email: updates.email, _id: { $ne: employee.userId } });
    if (emailTaken) {
      throw new AppError('Another account already uses this email.', 409);
    }
    userUpdates.email = updates.email;
  }

  if (updates.fullName) {
    userUpdates.name = updates.fullName;
  }
  if (typeof updates.isActive === 'boolean') {
    userUpdates.isActive = updates.isActive;
  }

  Object.assign(employee, {
    ...updates,
    ...(updates.joiningDate ? { joiningDate: new Date(updates.joiningDate) } : {}),
  });
  await employee.save();

  if (Object.keys(userUpdates).length > 0) {
    await User.findByIdAndUpdate(employee.userId, userUpdates);
  }

  await logActivity({
    actorUser: req.user,
    action: 'employee_updated',
    entityType: 'Employee',
    entityId: employee._id,
    description: `Updated employee profile for ${employee.fullName}`,
  });

  const tasks = await OnboardingTask.find({ employeeId: employee._id });
  const progress = calculateCompletionStats(tasks);

  return sendSuccess(res, {
    message: 'Employee updated successfully',
    data: { employee, progress },
  });
});

const deleteEmployee = asyncHandler(async (req, res) => {
  const employee = await Employee.findOne({
    _id: req.params.id,
    organizationId: req.user.organizationId,
  });

  if (!employee) {
    throw new AppError('Employee not found.', 404);
  }

  const mode = req.query.mode === 'deactivate' ? 'deactivate' : 'delete';

  if (mode === 'deactivate') {
    employee.isActive = false;
    await employee.save();
    await User.findByIdAndUpdate(employee.userId, { isActive: false });
    await logActivity({
      actorUser: req.user,
      action: 'employee_deactivated',
      entityType: 'Employee',
      entityId: employee._id,
      description: `Deactivated employee ${employee.fullName} (${employee.employeeId})`,
    });

    return sendSuccess(res, {
      message: 'Employee deactivated successfully',
      data: { employee },
    });
  }

  await Promise.all([
    OnboardingTask.deleteMany({ employeeId: employee._id }),
    Notification.deleteMany({ relatedEmployeeId: employee._id }),
    Employee.findByIdAndDelete(employee._id),
    User.findByIdAndDelete(employee.userId),
  ]);

  await logActivity({
    actorUser: req.user,
    action: 'employee_deleted',
    entityType: 'Employee',
    entityId: employee._id,
    description: `Deleted employee ${employee.fullName} (${employee.employeeId})`,
  });

  return sendSuccess(res, {
    message: 'Employee deleted successfully',
    data: null,
  });
});

module.exports = {
  createEmployee,
  listEmployees,
  getEmployee,
  updateEmployee,
  deleteEmployee,
};

