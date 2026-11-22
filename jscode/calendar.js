document.addEventListener("DOMContentLoaded", function () {
    const calendarGrid = document.getElementById("calendarGrid");
    const monthYear = document.getElementById("monthYear");
    const previousMonth = document.getElementById("previousMonth");
    const nextMonth = document.getElementById("nextMonth");
    const deadlineTable = document.getElementById("deadlineTable");
    const errorMessage = document.getElementById("calendarError");

    const today = new Date();
    let currentDate = new Date(today.getFullYear(), today.getMonth(), 1);
    let tasks = [];

    previousMonth.addEventListener("click", function () {
        currentDate = new Date(
            currentDate.getFullYear(),
            currentDate.getMonth() - 1,
            1
        );
        renderCalendar();
    });

    nextMonth.addEventListener("click", function () {
        currentDate = new Date(
            currentDate.getFullYear(),
            currentDate.getMonth() + 1,
            1
        );
        renderCalendar();
    });

    renderCalendar();
    loadTasks();

    async function loadTasks() {
        try {
            const response = await fetch("../backend/calendar.php", {
                credentials: "same-origin",
                headers: { "Accept": "application/json" }
            });
            const data = await response.json();

            if (response.status === 401) {
                window.location.href = "LoginPage.html";
                return;
            }
            if (!response.ok) {
                throw new Error(data.message || "Could not load calendar tasks.");
            }
            if (!Array.isArray(data.tasks)) {
                throw new Error("The server returned invalid calendar data.");
            }

            tasks = data.tasks.filter(function (task) {
                return typeof task.due_date === "string" && task.due_date.length > 0;
            });
            renderCalendar();
            renderDeadlineTable();
            errorMessage.hidden = true;
        } catch (error) {
            console.error("Could not load calendar tasks:", error);
            errorMessage.textContent = error.message || "Could not load calendar tasks.";
            errorMessage.hidden = false;
            renderDeadlineTable();
        }
    }

    function renderCalendar() {
        calendarGrid.replaceChildren();
        monthYear.textContent = new Intl.DateTimeFormat(undefined, {
            month: "long",
            year: "numeric"
        }).format(currentDate);

        const tasksByDate = tasks.reduce(function (grouped, task) {
            if (!grouped[task.due_date]) {
                grouped[task.due_date] = [];
            }
            grouped[task.due_date].push(task);
            return grouped;
        }, Object.create(null));

        const firstOfMonth = new Date(
            currentDate.getFullYear(),
            currentDate.getMonth(),
            1
        );
        const gridStart = new Date(
            currentDate.getFullYear(),
            currentDate.getMonth(),
            1 - firstOfMonth.getDay()
        );
        const todayKey = toDateKey(today);

        for (let offset = 0; offset < 42; offset += 1) {
            const date = new Date(
                gridStart.getFullYear(),
                gridStart.getMonth(),
                gridStart.getDate() + offset
            );
            const dateKey = toDateKey(date);
            const dayTasks = tasksByDate[dateKey] || [];
            const dayElement = document.createElement("div");
            dayElement.className = "calendar-day";
            dayElement.setAttribute("role", "group");
            dayElement.setAttribute(
                "aria-label",
                formatDate(dateKey) + (dayTasks.length ? ", " + dayTasks.length + " tasks" : "")
            );

            if (date.getMonth() !== currentDate.getMonth()) {
                dayElement.classList.add("other-month");
            }
            if (dateKey === todayKey) {
                dayElement.classList.add("today");
            }
            if (dayTasks.length) {
                dayElement.classList.add("has-deadline");
                if (dayTasks.some(function (task) {
                    return normalizeStatus(task.status) === "progress";
                })) {
                    dayElement.classList.add("in-progress");
                }
            }

            const number = document.createElement("span");
            number.className = "day-number";
            number.textContent = String(date.getDate());
            dayElement.appendChild(number);

            if (dayTasks.length) {
                dayElement.appendChild(createDayEvents(dayTasks));
            }

            calendarGrid.appendChild(dayElement);
        }
    }

    function createDayEvents(dayTasks) {
        const eventList = document.createElement("div");
        eventList.className = "calendar-events";
        const visibleTasks = dayTasks.slice(0, 2);

        visibleTasks.forEach(function (task) {
            const event = document.createElement("div");
            event.className = "calendar-event";
            const status = normalizeStatus(task.status);
            if (status === "progress") {
                event.classList.add("progress");
            } else if (status === "done") {
                event.classList.add("done");
            }
            event.textContent = task.title;
            event.title = task.title + " - " + task.project_name;
            eventList.appendChild(event);
        });

        if (dayTasks.length > visibleTasks.length) {
            const more = document.createElement("span");
            more.className = "calendar-more";
            more.textContent = "+" + (dayTasks.length - visibleTasks.length) + " more";
            eventList.appendChild(more);
        }

        return eventList;
    }

    function renderDeadlineTable() {
        deadlineTable.replaceChildren();

        if (!tasks.length) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");
            cell.className = "calendar-empty";
            cell.colSpan = 5;
            cell.textContent = "No task deadlines yet.";
            row.appendChild(cell);
            deadlineTable.appendChild(row);
            return;
        }

        tasks.forEach(function (task) {
            const row = document.createElement("tr");

            const dateCell = document.createElement("td");
            const dateBadge = document.createElement("span");
            dateBadge.className = "date-badge";
            dateBadge.textContent = formatDate(task.due_date);
            dateCell.appendChild(dateBadge);

            const titleCell = document.createElement("td");
            titleCell.className = "task-name";
            titleCell.textContent = task.title;

            const projectCell = document.createElement("td");
            projectCell.textContent = task.project_name || "Personal";

            const descriptionCell = document.createElement("td");
            descriptionCell.textContent = task.description || "No description";

            const statusCell = document.createElement("td");
            const statusBadge = document.createElement("span");
            const status = normalizeStatus(task.status);
            statusBadge.className = "status status-" + status;
            statusBadge.textContent = formatStatus(status);
            statusCell.appendChild(statusBadge);

            row.append(dateCell, titleCell, projectCell, descriptionCell, statusCell);
            deadlineTable.appendChild(row);
        });
    }

    function normalizeStatus(status) {
        const value = String(status || "").trim().toLowerCase();
        if (["doing", "in progress", "in_progress"].includes(value)) {
            return "progress";
        }
        if (["done", "complete", "completed"].includes(value)) {
            return "done";
        }
        return "todo";
    }

    function formatStatus(status) {
        if (status === "progress") {
            return "In Progress";
        }
        return status === "done" ? "Done" : "To Do";
    }

    function toDateKey(date) {
        return date.getFullYear() + "-" +
            String(date.getMonth() + 1).padStart(2, "0") + "-" +
            String(date.getDate()).padStart(2, "0");
    }

    function formatDate(dateValue) {
        const parts = dateValue.split("-").map(Number);
        return new Intl.DateTimeFormat(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric"
        }).format(new Date(parts[0], parts[1] - 1, parts[2]));
    }
});
