const OnboardingTemplate = require('../models/OnboardingTemplate');
const OnboardingTask = require('../models/OnboardingTask');
const Employee = require('../models/Employee');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/response');
const { syncEmployeeOnboardingStatus } = require('../services/progressService');
const { createNotification } = require('../services/notificationService');
const { logActivity } = require('../services/activityService');

const createTemplate = asyncHandler(async (req, res) => {
  const template = await OnboardingTemplate.create({
    ...req.body,
    createdBy: req.user._id,
    organizationId: req.user.organizationId,
  });

  await logActivity({
    actorUser: req.user,
    action: 'template_created',
    entityType: 'OnboardingTemplate',
    entityId: template._id,
    description: `Created onboarding template "${template.name}" (${template.tasks.length} tasks)`,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Onboarding template created successfully',
    data: template,
  });
});

const listTemplates = asyncHandler(async (req, res) => {
  const templates = await OnboardingTemplate.find({
    organizationId: req.user.organizationId,
  })
    .populate('createdBy', 'name email')
    .sort({ createdAt: -1 });

  return sendSuccess(res, {
    message: 'Onboarding templates retrieved',
    data: templates,
  });
});

const updateTemplate = asyncHandler(async (req, res) => {
  const template = await OnboardingTemplate.findOneAndUpdate(
    { _id: req.params.id, organizationId: req.user.organizationId },
    req.body,
    { new: true, runValidators: true }
  );

  if (!template) {
    throw new AppError('Onboarding template not found.', 404);
  }

  return sendSuccess(res, {
    message: 'Template updated successfully',
    data: template,
  });
});

const deleteTemplate = asyncHandler(async (req, res) => {
  const template = await OnboardingTemplate.findOneAndDelete({
    _id: req.params.id,
    organizationId: req.user.organizationId,
  });

  if (!template) {
    throw new AppError('Onboarding template not found.', 404);
  }

  return sendSuccess(res, {
    message: 'Template deleted successfully',
    data: null,
  });
});

const applyTemplateToEmployee = asyncHandler(async (req, res) => {
  const { employeeId, startDate } = req.body;
  const orgId = req.user.organizationId;

  const [template, employee] = await Promise.all([
    OnboardingTemplate.findOne({ _id: req.params.id, organizationId: orgId }),
    Employee.findOne({ _id: employeeId, organizationId: orgId }),
  ]);

  if (!template) {
    throw new AppError('Onboarding template not found.', 404);
  }
  if (!employee) {
    throw new AppError('Employee not found.', 404);
  }

  const baseDate = startDate ? new Date(startDate) : new Date(employee.joiningDate || Date.now());
  const tasksPayload = template.tasks.map((item) => ({
    title: item.title,
    description: item.description,
    employeeId: employee._id,
    assignedBy: req.user._id,
    templateId: template._id,
    category: item.category,
    priority: item.priority,
    status: 'pending',
    dueDate: new Date(baseDate.getTime() + (item.relativeDueDays || 7) * 24 * 60 * 60 * 1000),
    organizationId: orgId,
  }));

  const createdTasks = await OnboardingTask.insertMany(tasksPayload);
  const syncResult = await syncEmployeeOnboardingStatus(employee._id);

  await createNotification({
    recipientUserId: employee.userId,
    type: 'task_assigned',
    title: 'New Onboarding Template Assigned',
    message: `${createdTasks.length} tasks from "${template.name}" have been added to your onboarding checklist.`,
    relatedEmployeeId: employee._id,
    organizationId: orgId,
  });

  await logActivity({
    actorUser: req.user,
    action: 'template_applied',
    entityType: 'OnboardingTemplate',
    entityId: template._id,
    description: `Applied template "${template.name}" (${createdTasks.length} tasks) to ${employee.fullName}`,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: `Applied template "${template.name}" (${createdTasks.length} tasks created)`,
    data: {
      tasksCreated: createdTasks.length,
      tasks: createdTasks,
      progress: syncResult?.stats || null,
    },
  });
});

module.exports = {
  createTemplate,
  listTemplates,
  updateTemplate,
  deleteTemplate,
  applyTemplateToEmployee,
};

