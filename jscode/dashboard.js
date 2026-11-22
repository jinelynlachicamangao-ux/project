document.addEventListener("DOMContentLoaded", function () {
    const menuButton = document.getElementById("menuToggle");
    const sidebar = document.getElementById("sidebar");
    const profileButton = document.getElementById("profileButton");
    const profileDropdown = document.getElementById("profileDropdown");
    const searchInput = document.getElementById("globalSearch");
    const profileName = document.getElementById("profileName");
    const profileEmail = document.getElementById("profileEmail");
    const welcomeMessage = document.querySelector(".welcome-section p");
    const avatar = document.querySelector(".profile-avatar");
    const currentDate = document.getElementById("currentDate");
    const dashboardError = document.getElementById("dashboardError");
    const addTaskButton = document.getElementById("addTaskButton");
    const taskModal = document.getElementById("taskModal");
    const taskForm = document.getElementById("taskForm");
    const taskFormError = document.getElementById("taskFormError");
    const taskProject = document.getElementById("newTaskProject");
    const taskTitle = document.getElementById("newTaskTitle");
    const saveTaskButton = document.getElementById("saveTask");

    let dashboardData = null;
    if (addTaskButton) {
        addTaskButton.disabled = true;
    }

    if (currentDate) {
        currentDate.textContent = new Intl.DateTimeFormat(undefined, {
            year: "numeric",
            month: "long",
            day: "numeric"
        }).format(new Date());
    }

    if (menuButton && sidebar) {
        menuButton.addEventListener("click", function () {
            if (window.innerWidth <= 800) {
                sidebar.classList.toggle("mobile-open");
            } else {
                document.body.classList.toggle("sidebar-collapsed");
            }
        });

        document.addEventListener("click", function (event) {
            if (
                window.innerWidth <= 800 &&
                !sidebar.contains(event.target) &&
                !menuButton.contains(event.target)
            ) {
                sidebar.classList.remove("mobile-open");
            }
        });

        window.addEventListener("resize", function () {
            if (window.innerWidth > 800) {
                sidebar.classList.remove("mobile-open");
            }
        });
    }

    document.querySelectorAll(".nav-item").forEach(function (item) {
        item.addEventListener("click", function () {
            const href = item.getAttribute("href") || "";
            const isLogout = item.classList.contains("logout");

            if (!isLogout && !href.startsWith("#")) {
                return;
            }

            document.querySelectorAll(".nav-item").forEach(function (navigationItem) {
                navigationItem.classList.remove("active");
            });
            item.classList.add("active");
        });
    });

    if (profileButton && profileDropdown) {
        profileButton.addEventListener("click", function (event) {
            event.stopPropagation();
            const isOpen = profileDropdown.classList.toggle("show");
            profileButton.setAttribute("aria-expanded", String(isOpen));
        });

        document.addEventListener("click", function (event) {
            if (
                !profileButton.contains(event.target) &&
                !profileDropdown.contains(event.target)
            ) {
                closeProfileMenu();
            }
        });

    }

    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            closeProfileMenu();
            closeTaskModal();
        }
    });

    if (searchInput) {
        searchInput.addEventListener("input", filterDashboardItems);
    }

    if (addTaskButton) {
        addTaskButton.addEventListener("click", openTaskModal);
    }

    document.getElementById("closeTaskModal")?.addEventListener("click", closeTaskModal);
    document.getElementById("cancelTask")?.addEventListener("click", closeTaskModal);
    taskModal?.querySelector("[data-close-task-modal]")?.addEventListener("click", closeTaskModal);
    taskForm?.addEventListener("submit", createTask);

    loadDashboard();

    async function loadDashboard() {
        try {
            const response = await fetch("../backend/dashboard.php", {
                credentials: "same-origin",
                headers: { "Accept": "application/json" }
            });
            const data = await response.json();

            if (response.status === 401) {
                window.location.href = "LoginPage.html";
                return;
            }

            if (!response.ok) {
                throw new Error(data.message || "Could not load dashboard data.");
            }

            dashboardData = data;
            renderDashboard(data);
            dashboardError.hidden = true;
        } catch (error) {
            console.error("Could not load dashboard data:", error);
            if (profileName) {
                profileName.textContent = "Profile unavailable";
            }
            dashboardError.textContent =
                error.message || "Could not load dashboard data. Please try again.";
            dashboardError.hidden = false;
            showLoadErrors();
        }
    }

    function renderDashboard(data) {
        if (profileName) {
            profileName.textContent = data.profile.first_name;
        }
        if (profileEmail) {
            profileEmail.textContent = data.profile.email;
        }
        if (welcomeMessage) {
            welcomeMessage.textContent =
                "Welcome back, " + data.profile.first_name + "! Here's what's happening with your personal tasks and projects.";
        }
        if (avatar) {
            avatar.textContent = data.profile.first_name.trim().charAt(0).toUpperCase();
        }

        Object.keys(data.stats).forEach(function (name) {
            const value = document.querySelector('[data-stat="' + name + '"]');
            if (value) {
                value.textContent = data.stats[name];
            }
        });

        renderDeadlines(data.deadlines);
        renderProjectTasks(data.tasks);
        renderPersonalTasks(data.personal_tasks);
        renderProjects(data.projects);
        renderActivity(data.activity);
        renderProjectOptions(data.projects);
        filterDashboardItems();

        const notificationButton = document.getElementById("notificationButton");
        const notificationDot = document.getElementById("notificationDot");
        const unreadCount = Number(data.unread_notifications) || 0;
        if (notificationButton) {
            notificationButton.setAttribute(
                "aria-label",
                unreadCount ? "Notifications, " + unreadCount + " unread" : "Notifications"
            );
        }
        if (notificationDot) {
            notificationDot.hidden = unreadCount === 0;
        }
    }

    function renderDeadlines(deadlines) {
        const list = document.getElementById("deadlineList");
        list.replaceChildren();

        if (!deadlines.length) {
            showEmpty(list, "No upcoming deadlines.");
            return;
        }

        deadlines.forEach(function (deadline) {
            const item = makeElement("div", "deadline-item");
            const icon = makeElement("div", "deadline-icon");
            const iconElement = makeElement("i", "fa-solid fa-calendar-day");
            const info = makeElement("div", "deadline-info");
            const title = makeElement("strong", "", deadline.title);
            const project = makeElement("span", "", deadline.project_name);
            const date = makeElement("div", "deadline-date");
            const parts = formatDateParts(deadline.due_date);

            icon.appendChild(iconElement);
            info.append(title, project);
            date.append(
                makeElement("strong", "", parts.day),
                makeElement("span", "", parts.year)
            );
            item.append(icon, info, date);
            list.appendChild(item);
        });
    }

    function renderProjectTasks(tasks) {
        const list = document.getElementById("taskList");
        list.replaceChildren();

        if (!tasks.length) {
            showEmpty(list, "No open tasks assigned to you.");
            return;
        }

        tasks.forEach(function (task) {
            const item = makeElement("div", "task-item");
            const label = makeElement("label", "task-check");
            const checkbox = document.createElement("input");
            const info = makeElement("div", "task-info");
            const title = makeElement("strong", "", task.title);
            const due = makeElement(
                "span",
                "",
                task.due_date ? formatDueLabel(task.due_date) : task.project_name
            );
            const statusName = normalizeStatus(task.status);
            const status = makeElement("span", "status " + statusName.className, statusName.label);

            checkbox.type = "checkbox";
            checkbox.checked = statusName.className === "done";
            checkbox.setAttribute("aria-label", "Mark " + task.title + " complete");
            checkbox.addEventListener("change", function () {
                updateTaskStatus(task.task_id, checkbox);
            });

            label.appendChild(checkbox);
            info.append(title, due);
            item.append(label, info, status);
            list.appendChild(item);
        });
    }

    function renderPersonalTasks(tasks) {
        const list = document.getElementById("personalTaskList");
        list.replaceChildren();

        if (!tasks.length) {
            showEmpty(list, "No open personal tasks.");
            return;
        }

        tasks.forEach(function (task) {
            const item = makeElement("div", "task-item");
            const label = makeElement("label", "task-check");
            const checkbox = document.createElement("input");
            const info = makeElement("div", "task-info");
            const title = makeElement("strong", "", task.title);
            const detail = makeElement(
                "span",
                "",
                task.due_date ? formatDueLabel(task.due_date) : (task.description || "Personal")
            );
            const statusName = normalizeStatus(task.status);
            const status = makeElement("span", "status " + statusName.className, statusName.label);

            checkbox.type = "checkbox";
            checkbox.checked = statusName.className === "done";
            checkbox.setAttribute("aria-label", "Mark " + task.title + " complete");
            checkbox.addEventListener("change", function () {
                updatePersonalTaskStatus(task.task_id, checkbox);
            });

            label.appendChild(checkbox);
            info.append(title, detail);
            item.append(label, info, status);
            list.appendChild(item);
        });
    }

    function renderProjects(projects) {
        const list = document.getElementById("projectProgressList");
        list.replaceChildren();

        if (!projects.length) {
            showEmpty(list, "No active projects available.");
            return;
        }

        projects.forEach(function (project) {
            const item = makeElement("div", "project-progress-item");
            const header = makeElement("div", "progress-header");
            const projectInfo = document.createElement("div");
            const title = makeElement("strong", "", project.project_name);
            const summary = makeElement(
                "span",
                "",
                project.completed_count + " of " + project.task_count + " tasks completed"
            );
            const percent = makeElement("strong", "", project.progress + "%");
            const progress = makeElement("div", "progress-bar");
            const fill = makeElement("div", "progress-fill");
            const members = makeElement("div", "project-members");

            fill.style.width = project.progress + "%";
            fill.setAttribute("role", "progressbar");
            fill.setAttribute("aria-valuenow", project.progress);
            fill.setAttribute("aria-valuemin", "0");
            fill.setAttribute("aria-valuemax", "100");
            fill.setAttribute("aria-label", project.project_name + " progress");
            projectInfo.append(title, summary);
            header.append(projectInfo, percent);
            progress.appendChild(fill);
            members.appendChild(
                makeElement("span", "", project.member_count + " active members")
            );
            item.append(header, progress, members);
            list.appendChild(item);
        });
    }

    function renderActivity(activity) {
        const list = document.getElementById("activityList");
        list.replaceChildren();

        if (!activity.length) {
            showEmpty(list, "No recent team activity.");
            return;
        }

        const avatarColors = ["blue-bg", "cyan-bg", "purple-bg"];
        activity.forEach(function (entry, index) {
            const item = makeElement("div", "activity-item");
            const initials = entry.first_name.trim().charAt(0).toUpperCase();
            const activityAvatar = makeElement(
                "div",
                "activity-avatar " + avatarColors[index % avatarColors.length],
                initials
            );
            const text = makeElement("div", "activity-text");
            const name = makeElement("strong", "", entry.first_name);
            const description = makeElement("span", "", entry.description);
            const time = makeElement("small", "", formatRelativeTime(entry.created_at));

            text.append(name, description, time);
            item.append(activityAvatar, text);
            list.appendChild(item);
        });
    }

    function renderProjectOptions(projects) {
        if (!taskProject) {
            return;
        }

        taskProject.replaceChildren();
        projects.forEach(function (project) {
            const option = document.createElement("option");
            option.value = project.project_id;
            option.textContent = project.project_name;
            taskProject.appendChild(option);
        });

        if (addTaskButton) {
            addTaskButton.disabled = projects.length === 0;
            addTaskButton.title = projects.length ? "" : "No active projects available";
        }
    }

    async function updateTaskStatus(taskId, checkbox) {
        const previousValue = !checkbox.checked;
        checkbox.disabled = true;

        try {
            await postAction({
                action: "update_task",
                task_id: taskId,
                status: checkbox.checked ? "done" : "todo"
            });
            await loadDashboard();
        } catch (error) {
            checkbox.checked = previousValue;
            dashboardError.textContent = error.message;
            dashboardError.hidden = false;
        } finally {
            checkbox.disabled = false;
        }
    }

    async function updatePersonalTaskStatus(taskId, checkbox) {
        const previousValue = !checkbox.checked;
        checkbox.disabled = true;

        try {
            await postAction({
                action: "update_status",
                task_id: taskId,
                status: checkbox.checked ? "done" : "todo"
            }, "../backend/personal_tasks.php");
            await loadDashboard();
        } catch (error) {
            checkbox.checked = previousValue;
            dashboardError.textContent = error.message;
            dashboardError.hidden = false;
        } finally {
            checkbox.disabled = false;
        }
    }

    async function createTask(event) {
        event.preventDefault();
        taskFormError.hidden = true;
        saveTaskButton.disabled = true;

        try {
            await postAction({
                action: "create_task",
                title: taskTitle.value,
                description: document.getElementById("newTaskDescription").value,
                project_id: taskProject.value,
                due_date: document.getElementById("newTaskDueDate").value
            });
            closeTaskModal();
            taskForm.reset();
            await loadDashboard();
        } catch (error) {
            taskFormError.textContent = error.message;
            taskFormError.hidden = false;
        } finally {
            saveTaskButton.disabled = false;
        }
    }

    async function postAction(payload, endpoint = "../backend/dashboard.php") {
        const response = await fetch(endpoint, {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });
        const result = await response.json();

        if (response.status === 401) {
            window.location.href = "LoginPage.html";
            throw new Error("Please log in to continue.");
        }
        if (!response.ok) {
            throw new Error(result.message || "Could not save your changes.");
        }

        return result;
    }

    function openTaskModal() {
        if (!taskModal || !dashboardData || !dashboardData.projects.length) {
            return;
        }

        taskModal.hidden = false;
        taskModal.setAttribute("aria-hidden", "false");
        taskTitle.focus();
    }

    function closeTaskModal() {
        if (!taskModal) {
            return;
        }

        taskModal.hidden = true;
        taskModal.setAttribute("aria-hidden", "true");
        if (taskFormError) {
            taskFormError.hidden = true;
        }
    }

    function closeProfileMenu() {
        if (profileDropdown && profileButton) {
            profileDropdown.classList.remove("show");
            profileButton.setAttribute("aria-expanded", "false");
        }
    }

    function filterDashboardItems() {
        if (!searchInput) {
            return;
        }

        const searchText = searchInput.value.trim().toLowerCase();
        document.querySelectorAll(
            ".task-item, .deadline-item, .activity-item, .project-progress-item"
        ).forEach(function (item) {
            item.style.display = item.textContent.toLowerCase().includes(searchText) ? "" : "none";
        });
    }

    function showLoadErrors() {
        [
            ["deadlineList", "Could not load deadlines."],
            ["taskList", "Could not load your tasks."],
            ["personalTaskList", "Could not load personal tasks."],
            ["projectProgressList", "Could not load projects."],
            ["activityList", "Could not load activity."]
        ].forEach(function (entry) {
            const list = document.getElementById(entry[0]);
            list.replaceChildren();
            showEmpty(list, entry[1]);
        });
    }

    function showEmpty(container, message) {
        container.appendChild(makeElement("p", "dashboard-empty", message));
    }

    function makeElement(tagName, className, text) {
        const element = document.createElement(tagName);
        if (className) {
            element.className = className;
        }
        if (text !== undefined) {
            element.textContent = text;
        }
        return element;
    }

    function normalizeStatus(status) {
        const value = String(status).trim().toLowerCase();
        if (["doing", "in progress", "in_progress"].includes(value)) {
            return { className: "progress", label: "In Progress" };
        }
        if (["done", "complete", "completed"].includes(value)) {
            return { className: "done", label: "Completed" };
        }
        return { className: "todo", label: "To Do" };
    }

    function formatDateParts(dateString) {
        const date = new Date(dateString + "T00:00:00");
        return {
            day: new Intl.DateTimeFormat(undefined, {
                month: "short",
                day: "numeric"
            }).format(date),
            year: new Intl.DateTimeFormat(undefined, {
                year: "numeric"
            }).format(date)
        };
    }

    function formatDueLabel(dateString) {
        const dueDate = new Date(dateString + "T00:00:00");
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const daysUntil = Math.round((dueDate - today) / 86400000);

        if (daysUntil < 0) {
            return "Overdue";
        }
        if (daysUntil === 0) {
            return "Due today";
        }
        if (daysUntil === 1) {
            return "Due tomorrow";
        }
        return "Due " + new Intl.DateTimeFormat(undefined, {
            month: "short",
            day: "numeric"
        }).format(dueDate);
    }

    function formatRelativeTime(dateString) {
        const date = new Date(dateString.replace(" ", "T"));
        const seconds = Math.round((date.getTime() - Date.now()) / 1000);
        const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

        if (Math.abs(seconds) < 60) {
            return formatter.format(seconds, "second");
        }
        if (Math.abs(seconds) < 3600) {
            return formatter.format(Math.round(seconds / 60), "minute");
        }
        if (Math.abs(seconds) < 86400) {
            return formatter.format(Math.round(seconds / 3600), "hour");
        }
        return formatter.format(Math.round(seconds / 86400), "day");
    }
});
