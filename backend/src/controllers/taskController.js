const OnboardingTask = require('../models/OnboardingTask');
const Employee = require('../models/Employee');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/response');
const { syncEmployeeOnboardingStatus } = require('../services/progressService');
const { createNotification } = require('../services/notificationService');
const { logActivity } = require('../services/activityService');

const createTask = asyncHandler(async (req, res) => {
  const { title, description, employeeId, category, priority, status, dueDate, notes } = req.body;
  const orgId = req.user.organizationId;

  const employee = await Employee.findOne({ _id: employeeId, organizationId: orgId });
  if (!employee) {
    throw new AppError('Assigned employee not found.', 404);
  }

  const task = await OnboardingTask.create({
    title,
    description,
    employeeId: employee._id,
    assignedBy: req.user._id,
    category,
    priority,
    status,
    dueDate: new Date(dueDate),
    completedAt: status === 'completed' ? new Date() : null,
    notes,
    organizationId: orgId,
  });

  await syncEmployeeOnboardingStatus(employee._id);
  await createNotification({
    recipientUserId: employee.userId,
    type: 'task_assigned',
    title: 'New Onboarding Task Assigned',
    message: `You have been assigned "${task.title}" (due ${new Date(task.dueDate).toLocaleDateString()}).`,
    relatedTaskId: task._id,
    relatedEmployeeId: employee._id,
    organizationId: orgId,
  });

  await logActivity({
    actorUser: req.user,
    action: 'task_created',
    entityType: 'OnboardingTask',
    entityId: task._id,
    description: `Assigned task "${task.title}" to ${employee.fullName}`,
  });

  const populated = await OnboardingTask.findById(task._id)
    .populate('employeeId', 'fullName employeeId department email')
    .populate('assignedBy', 'name email');

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Onboarding task created successfully',
    data: populated,
  });
});

const listTasks = asyncHandler(async (req, res) => {
  const { employeeId, status, priority, category, search, page = 1, limit = 50 } = req.query;
  const orgId = req.user.organizationId;

  const filter = { organizationId: orgId };

  if (req.user.role !== 'admin') {
    if (!req.employee) {
      return sendSuccess(res, { message: 'Tasks retrieved', data: [], meta: { total: 0, page: 1, limit } });
    }
    filter.employeeId = req.employee._id;
  } else if (employeeId) {
    filter.employeeId = employeeId;
  }

  if (priority) filter.priority = priority;
  if (category) filter.category = category;

  if (status === 'overdue') {
    filter.status = { $ne: 'completed' };
    filter.dueDate = { $lt: new Date() };
  } else if (status) {
    filter.status = status;
  }

  if (search) {
    const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ title: regex }, { description: regex }];
  }

  const skip = (page - 1) * limit;
  const [tasks, total] = await Promise.all([
    OnboardingTask.find(filter)
      .populate('employeeId', 'fullName employeeId department email')
      .populate('assignedBy', 'name email')
      .sort({ dueDate: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    OnboardingTask.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    message: 'Tasks retrieved successfully',
    data: tasks,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

const getTask = asyncHandler(async (req, res) => {
  const task = await OnboardingTask.findOne({
    _id: req.params.id,
    organizationId: req.user.organizationId,
  })
    .populate('employeeId', 'fullName employeeId department email userId')
    .populate('assignedBy', 'name email');

  if (!task) {
    throw new AppError('Task not found.', 404);
  }

  if (
    req.user.role !== 'admin' &&
    (!req.employee || task.employeeId._id.toString() !== req.employee._id.toString())
  ) {
    throw new AppError('You are not authorized to access this task.', 403);
  }

  return sendSuccess(res, {
    message: 'Task retrieved successfully',
    data: task,
  });
});

const updateTask = asyncHandler(async (req, res) => {
  const task = await OnboardingTask.findOne({
    _id: req.params.id,
    organizationId: req.user.organizationId,
  });

  if (!task) {
    throw new AppError('Task not found.', 404);
  }

  const previousEmployeeId = task.employeeId.toString();
  const updates = req.body;

  if (updates.employeeId) {
    const targetEmp = await Employee.findOne({
      _id: updates.employeeId,
      organizationId: req.user.organizationId,
    });
    if (!targetEmp) {
      throw new AppError('Target employee not found.', 404);
    }
  }

  Object.assign(task, {
    ...updates,
    ...(updates.dueDate ? { dueDate: new Date(updates.dueDate) } : {}),
  });

  if (updates.status === 'completed' && !task.completedAt) {
    task.completedAt = new Date();
  } else if (updates.status && updates.status !== 'completed') {
    task.completedAt = null;
  }

  await task.save();

  await syncEmployeeOnboardingStatus(task.employeeId);
  if (previousEmployeeId !== task.employeeId.toString()) {
    await syncEmployeeOnboardingStatus(previousEmployeeId);
  }

  await logActivity({
    actorUser: req.user,
    action: 'task_updated',
    entityType: 'OnboardingTask',
    entityId: task._id,
    description: `Updated onboarding task "${task.title}"`,
  });

  const populated = await OnboardingTask.findById(task._id)
    .populate('employeeId', 'fullName employeeId department email')
    .populate('assignedBy', 'name email');

  return sendSuccess(res, {
    message: 'Task updated successfully',
    data: populated,
  });
});

const deleteTask = asyncHandler(async (req, res) => {
  const task = await OnboardingTask.findOneAndDelete({
    _id: req.params.id,
    organizationId: req.user.organizationId,
  });

  if (!task) {
    throw new AppError('Task not found.', 404);
  }

  await syncEmployeeOnboardingStatus(task.employeeId);
  await logActivity({
    actorUser: req.user,
    action: 'task_deleted',
    entityType: 'OnboardingTask',
    entityId: task._id,
    description: `Deleted onboarding task "${task.title}"`,
  });

  return sendSuccess(res, {
    message: 'Task deleted successfully',
    data: null,
  });
});

const updateTaskStatus = asyncHandler(async (req, res) => {
  const { status, notes } = req.body;
  const orgId = req.user.organizationId;

  const task = await OnboardingTask.findOne({
    _id: req.params.id,
    organizationId: orgId,
  });

  if (!task) {
    throw new AppError('Task not found.', 404);
  }

  if (
    req.user.role !== 'admin' &&
    (!req.employee || task.employeeId.toString() !== req.employee._id.toString())
  ) {
    throw new AppError('You are not authorized to update another employee task.', 403);
  }

  task.status = status;
  task.completedAt = status === 'completed' ? new Date() : null;
  if (notes !== undefined) {
    task.notes = notes;
  }
  await task.save();

  const syncResult = await syncEmployeeOnboardingStatus(task.employeeId);

  if (
    syncResult?.stats?.totalTasks > 0 &&
    syncResult.stats.completedTasks === syncResult.stats.totalTasks
  ) {
    const employee = syncResult.employee;
    await createNotification({
      recipientUserId: employee.userId,
      type: 'milestone_completed',
      title: 'Onboarding 100% Complete!',
      message: 'Congratulations! You have completed all your assigned onboarding tasks.',
      relatedEmployeeId: employee._id,
      dedupeKey: `milestone_complete:${employee._id}:${syncResult.stats.totalTasks}`,
      organizationId: orgId,
    });

    const admins = await User.find({ organizationId: orgId, role: 'admin', isActive: true }).select('_id');
    for (const admin of admins) {
      await createNotification({
        recipientUserId: admin._id,
        type: 'milestone_completed',
        title: 'Employee Completed Onboarding',
        message: `${employee.fullName} (${employee.employeeId}) has completed 100% of their onboarding tasks.`,
        relatedEmployeeId: employee._id,
        dedupeKey: `admin_milestone:${admin._id}:${employee._id}:${syncResult.stats.totalTasks}`,
        organizationId: orgId,
      });
    }
  }

  await logActivity({
    actorUser: req.user,
    action: 'task_status_updated',
    entityType: 'OnboardingTask',
    entityId: task._id,
    description: `Marked task "${task.title}" as ${status}`,
  });

  const populated = await OnboardingTask.findById(task._id)
    .populate('employeeId', 'fullName employeeId department email')
    .populate('assignedBy', 'name email');

  return sendSuccess(res, {
    message: 'Task status updated successfully',
    data: {
      task: populated,
      progress: syncResult?.stats || null,
    },
  });
});

module.exports = {
  createTask,
  listTasks,
  getTask,
  updateTask,
  deleteTask,
  updateTaskStatus,
};

