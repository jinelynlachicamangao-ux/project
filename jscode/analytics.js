document.addEventListener("DOMContentLoaded", function () {
    const progressList = document.getElementById("progressList");
    const errorMessage = document.getElementById("analyticsError");
    const metrics = {
        projects: document.getElementById("projectCount"),
        tasks: document.getElementById("taskCount"),
        completed: document.getElementById("completedCount"),
        inProgress: document.getElementById("inProgressCount"),
        overdue: document.getElementById("overdueCount")
    };

    loadAnalytics();

    async function loadAnalytics() {
        try {
            const response = await fetch("../backend/analytics.php", {
                credentials: "same-origin",
                headers: { "Accept": "application/json" }
            });
            const data = await response.json();

            if (response.status === 401) {
                window.location.href = "LoginPage.html";
                return;
            }
            if (!response.ok) {
                throw new Error(data.message || "Could not load analytics.");
            }
            if (!Array.isArray(data.projects)) {
                throw new Error("The server returned invalid project analytics.");
            }

            renderAnalytics(data.projects);
            errorMessage.hidden = true;
        } catch (error) {
            console.error("Could not load analytics:", error);
            errorMessage.textContent = error.message || "Could not load analytics.";
            errorMessage.hidden = false;
            progressList.replaceChildren();
            appendMessage(progressList, "Project analytics are unavailable.");
        }
    }

    function renderAnalytics(projects) {
        const totals = projects.reduce(function (result, project) {
            result.tasks += Number(project.task_count) || 0;
            result.completed += Number(project.completed_count) || 0;
            result.inProgress += Number(project.in_progress_count) || 0;
            result.overdue += Number(project.overdue_count) || 0;
            return result;
        }, { tasks: 0, completed: 0, inProgress: 0, overdue: 0 });

        metrics.projects.textContent = projects.length;
        metrics.tasks.textContent = totals.tasks;
        metrics.completed.textContent = totals.completed;
        metrics.inProgress.textContent = totals.inProgress;
        metrics.overdue.textContent = totals.overdue;
        progressList.replaceChildren();

        if (!projects.length) {
            appendMessage(progressList, "No active projects yet.");
            return;
        }

        projects.slice().sort(function (left, right) {
            const overdueDifference =
                (Number(right.overdue_count) || 0) - (Number(left.overdue_count) || 0);
            if (overdueDifference) {
                return overdueDifference;
            }
            const leftTasks = Number(left.task_count) || 0;
            const rightTasks = Number(right.task_count) || 0;
            const leftProgress = leftTasks
                ? (Number(left.completed_count) || 0) / leftTasks
                : 0;
            const rightProgress = rightTasks
                ? (Number(right.completed_count) || 0) / rightTasks
                : 0;
            return leftProgress - rightProgress;
        }).forEach(function (project) {
            progressList.appendChild(createProgressRow(project));
        });
    }

    function createProgressRow(project) {
        const taskCount = Number(project.task_count) || 0;
        const completedCount = Number(project.completed_count) || 0;
        const progress = taskCount
            ? Math.round(completedCount * 100 / taskCount)
            : 0;
        const row = document.createElement("article");
        row.className = "progress-row";

        const header = document.createElement("div");
        header.className = "progress-row-header";

        const label = document.createElement("strong");
        label.textContent = project.project_name;

        const value = document.createElement("span");
        value.textContent = progress + "%";

        const detail = document.createElement("p");
        detail.className = "progress-detail";
        detail.textContent = taskCount
            ? completedCount + " of " + taskCount + " tasks completed | " +
              (Number(project.in_progress_count) || 0) + " in progress | " +
              (Number(project.overdue_count) || 0) + " overdue"
            : "No tasks yet";

        const description = document.createElement("p");
        description.className = "progress-description";
        description.textContent = project.description || "No project details yet.";

        const owner = document.createElement("span");
        owner.className = "progress-owner";
        owner.textContent = "Admin: " + (project.admin_name || "Project creator");

        const bar = document.createElement("div");
        bar.className = "progress-bar";
        bar.setAttribute("role", "progressbar");
        bar.setAttribute("aria-label", project.project_name + " progress");
        bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", "100");
        bar.setAttribute("aria-valuenow", String(progress));

        const fill = document.createElement("div");
        fill.className = "progress-fill";
        fill.style.width = progress + "%";
        bar.appendChild(fill);

        header.append(label, value);
        row.append(header, description, owner, detail, bar);
        return row;
    }

    function appendMessage(container, message) {
        const empty = document.createElement("p");
        empty.className = "analytics-empty";
        empty.textContent = message;
        container.appendChild(empty);
    }
});
