const Employee = require('../models/Employee');
const OnboardingTask = require('../models/OnboardingTask');
const ActivityLog = require('../models/ActivityLog');
const Notification = require('../models/Notification');
const Resource = require('../models/Resource');
const Document = require('../models/Document');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/response');
const { calculateCompletionStats } = require('../services/progressService');
const { syncDeadlineNotificationsForUser } = require('../services/notificationService');

const getAdminDashboard = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId;

  const [employees, tasks, recentActivities, totalDocuments, totalResources] = await Promise.all([
    Employee.find({ organizationId: orgId, isActive: true }).sort({ createdAt: -1 }),
    OnboardingTask.find({ organizationId: orgId }).select('employeeId status dueDate category priority completedAt'),
    ActivityLog.find({ organizationId: orgId }).sort({ createdAt: -1 }).limit(10),
    Document.countDocuments({ organizationId: orgId, status: 'indexed' }),
    Resource.countDocuments({ organizationId: orgId }),
  ]);

  const now = new Date();
  const totalEmployees = employees.length;
  const completedOnboardings = employees.filter((e) => e.onboardingStatus === 'completed').length;
  const currentlyOnboarding = employees.filter((e) => e.onboardingStatus !== 'completed').length;

  const taskStats = calculateCompletionStats(tasks, now);

  // Build per-employee task map for department and recent employee progress
  const tasksByEmp = new Map();
  for (const t of tasks) {
    const key = t.employeeId.toString();
    if (!tasksByEmp.has(key)) tasksByEmp.set(key, []);
    tasksByEmp.get(key).push(t);
  }

  const deptMap = new Map();
  for (const emp of employees) {
    if (!deptMap.has(emp.department)) {
      deptMap.set(emp.department, { department: emp.department, employeeCount: 0, tasks: [] });
    }
    const entry = deptMap.get(emp.department);
    entry.employeeCount += 1;
    const empTasks = tasksByEmp.get(emp._id.toString()) || [];
    entry.tasks.push(...empTasks);
  }

  const departmentProgress = Array.from(deptMap.values()).map((dept) => {
    const stats = calculateCompletionStats(dept.tasks, now);
    return {
      department: dept.department,
      employeeCount: dept.employeeCount,
      ...stats,
    };
  });

  const statusDistribution = [
    { name: 'Not Started', value: employees.filter((e) => e.onboardingStatus === 'not_started').length },
    { name: 'In Progress', value: employees.filter((e) => e.onboardingStatus === 'in_progress').length },
    { name: 'Completed', value: completedOnboardings },
  ];

  const recentEmployees = employees.slice(0, 6).map((emp) => ({
    _id: emp._id,
    fullName: emp.fullName,
    employeeId: emp.employeeId,
    department: emp.department,
    jobRole: emp.jobRole,
    onboardingStatus: emp.onboardingStatus,
    joiningDate: emp.joiningDate,
    progress: calculateCompletionStats(tasksByEmp.get(emp._id.toString()) || [], now),
  }));

  const payload = {
    summary: {
      totalEmployees,
      currentlyOnboarding,
      completedOnboardings,
      totalTasks: taskStats.totalTasks,
      completedTasks: taskStats.completedTasks,
      pendingTasks: taskStats.pendingTasks,
      inProgressTasks: taskStats.inProgressTasks,
      overdueTasks: taskStats.overdueTasks,
      overallCompletionPercentage: taskStats.completionPercentage,
      indexedDocuments: totalDocuments,
      totalResources,
    },
    departmentProgress,
    statusDistribution,
    recentEmployees,
    recentActivities,
  };

  return sendSuccess(res, {
    message: 'Admin dashboard retrieved',
    data: payload,
  });
});

const getAnalytics = asyncHandler(async (req, res) => {
  const orgId = req.user.organizationId;

  const [employees, tasks] = await Promise.all([
    Employee.find({ organizationId: orgId, isActive: true }),
    OnboardingTask.find({ organizationId: orgId }),
  ]);

  const now = new Date();
  const overall = calculateCompletionStats(tasks, now);

  const tasksByEmp = new Map();
  for (const t of tasks) {
    const key = t.employeeId.toString();
    if (!tasksByEmp.has(key)) tasksByEmp.set(key, []);
    tasksByEmp.get(key).push(t);
  }

  const deptMap = new Map();
  for (const emp of employees) {
    if (!deptMap.has(emp.department)) {
      deptMap.set(emp.department, { department: emp.department, employees: 0, tasks: [] });
    }
    const bucket = deptMap.get(emp.department);
    bucket.employees += 1;
    bucket.tasks.push(...(tasksByEmp.get(emp._id.toString()) || []));
  }

  const departmentProgress = Array.from(deptMap.values()).map((d) => ({
    department: d.department,
    employees: d.employees,
    ...calculateCompletionStats(d.tasks, now),
  }));

  const categories = ['documentation', 'it_setup', 'compliance', 'training', 'orientation', 'other'];
  const categoryBreakdown = categories.map((category) => {
    const matching = tasks.filter((t) => t.category === category);
    return {
      category,
      ...calculateCompletionStats(matching, now),
    };
  });

  const priorities = ['low', 'medium', 'high', 'urgent'];
  const priorityBreakdown = priorities.map((priority) => ({
    priority,
    count: tasks.filter((t) => t.priority === priority).length,
    completed: tasks.filter((t) => t.priority === priority && t.status === 'completed').length,
  }));

  const taskStatusBreakdown = [
    { status: 'Completed', count: overall.completedTasks },
    { status: 'In Progress', count: overall.inProgressTasks },
    { status: 'Pending', count: overall.pendingTasks },
    { status: 'Overdue', count: overall.overdueTasks },
  ];

  // Weekly completion trend (last 6 weeks)
  const weeklyTrend = [];
  for (let i = 5; i >= 0; i -= 1) {
    const end = new Date(now.getTime() - i * 7 * 24 * 60 * 60 * 1000);
    const start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000);
    const completedInWeek = tasks.filter(
      (t) => t.completedAt && new Date(t.completedAt) >= start && new Date(t.completedAt) < end
    ).length;
    const assignedInWeek = tasks.filter(
      (t) => t.createdAt && new Date(t.createdAt) >= start && new Date(t.createdAt) < end
    ).length;
    weeklyTrend.push({
      week: `W-${i === 0 ? 'Current' : i}`,
      completed: completedInWeek,
      assigned: assignedInWeek,
    });
  }

  const payload = {
    overall,
    totalEmployees: employees.length,
    departmentProgress,
    categoryBreakdown,
    priorityBreakdown,
    taskStatusBreakdown,
    weeklyTrend,
  };

  return sendSuccess(res, {
    message: 'Analytics retrieved',
    data: payload,
  });
});

const getEmployeeDashboard = asyncHandler(async (req, res) => {
  await syncDeadlineNotificationsForUser(req.user);

  const employee =
    req.employee ||
    (await Employee.findOne({ userId: req.user._id, organizationId: req.user.organizationId }));

  const resourceFilter = {
    organizationId: req.user.organizationId,
    ...(req.user.role === 'admin'
      ? {}
      : {
          $or: [
            { accessLevel: 'all' },
            ...(employee?.department
              ? [{ accessLevel: 'department', allowedDepartments: employee.department }]
              : []),
          ],
        }),
  };

  const [tasks, unreadNotificationsCount, authorizedResourcesCount] = await Promise.all([
    employee
      ? OnboardingTask.find({ employeeId: employee._id }).sort({ dueDate: 1 })
      : Promise.resolve([]),
    Notification.countDocuments({ recipientUserId: req.user._id, isRead: false }),
    Resource.countDocuments(resourceFilter),
  ]);

  const now = new Date();
  const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const progress = calculateCompletionStats(tasks, now);

  const overdueTasks = tasks.filter((t) => t.status !== 'completed' && new Date(t.dueDate) < now);
  const upcomingTasks = tasks.filter(
    (t) => t.status !== 'completed' && new Date(t.dueDate) >= now && new Date(t.dueDate) <= nextWeek
  );

  return sendSuccess(res, {
    message: 'Employee dashboard retrieved',
    data: {
      employee,
      progress,
      overdueTasks,
      upcomingTasks,
      recentTasks: tasks.slice(0, 8),
      unreadNotificationsCount,
      authorizedResourcesCount,
    },
  });
});

module.exports = {
  getAdminDashboard,
  getAnalytics,
  getEmployeeDashboard,
};

