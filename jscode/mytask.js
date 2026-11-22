document.addEventListener("DOMContentLoaded", function () {
    const addButton = document.getElementById("addBtn");
    const taskModal = document.getElementById("taskModal");
    const taskForm = document.getElementById("taskForm");
    const cancelButton = document.getElementById("cancelBtn");
    const closeButton = document.getElementById("closeModalBtn");
    const taskTitle = document.getElementById("taskTitle");
    const titleInput = document.getElementById("taskTitleInput");
    const descriptionInput = document.getElementById("taskDescInput");
    const statusInput = document.getElementById("taskStatusInput");
    const dueDateInput = document.getElementById("taskDueDateInput");
    const errorMessage = document.getElementById("taskBoardError");
    const taskLists = {
        todo: document.getElementById("todoList"),
        doing: document.getElementById("doingList"),
        done: document.getElementById("doneList")
    };

    let tasks = [];

    addButton.addEventListener("click", openModal);
    cancelButton.addEventListener("click", closeModal);
    closeButton.addEventListener("click", closeModal);
    taskModal.addEventListener("click", function (event) {
        if (event.target === taskModal) {
            closeModal();
        }
    });
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && taskModal.classList.contains("show")) {
            closeModal();
        }
    });
    taskForm.addEventListener("submit", createTask);

    Object.keys(taskLists).forEach(function (status) {
        const list = taskLists[status];
        list.addEventListener("dragover", function (event) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
        });
        list.addEventListener("dragenter", function (event) {
            event.preventDefault();
            list.classList.add("is-drop-target");
        });
        list.addEventListener("dragleave", function (event) {
            if (!list.contains(event.relatedTarget)) {
                list.classList.remove("is-drop-target");
            }
        });
        list.addEventListener("drop", function (event) {
            event.preventDefault();
            list.classList.remove("is-drop-target");
            const taskId = Number(event.dataTransfer.getData("text/plain"));
            const task = tasks.find(function (item) {
                return Number(item.task_id) === taskId;
            });
            if (Number.isInteger(taskId) && task && normalizeStatus(task.status) !== status) {
                updateTaskStatus(task, status);
            }
        });
    });

    if (window.location.protocol === "file:") {
        showError(new Error(
            "Open Personal Tasks through XAMPP at http://localhost/project/Pages/mytask.html so it can load your tasks from MySQL."
        ));
        addButton.disabled = true;
    } else {
        loadTasks();
    }

    async function loadTasks() {
        try {
            const response = await fetch("../backend/personal_tasks.php", {
                credentials: "same-origin",
                headers: { "Accept": "application/json" }
            });
            const data = await readResponse(response);

            if (response.status === 401) {
                window.location.href = "LoginPage.html";
                return;
            }
            if (!response.ok) {
                throw new Error(data.message || "Could not load tasks.");
            }

            tasks = data.tasks;
            renderTasks();
            errorMessage.hidden = true;
            addButton.disabled = false;
        } catch (error) {
            showError(error);
            renderTasks();
            addButton.disabled = true;
        }
    }

    function openModal() {
        taskForm.reset();
        taskModal.classList.add("show");
        taskModal.setAttribute("aria-hidden", "false");
        taskTitle.textContent = "Create a task";
        titleInput.focus();
    }

    function closeModal() {
        taskModal.classList.remove("show");
        taskModal.setAttribute("aria-hidden", "true");
        taskForm.reset();
    }

    async function createTask(event) {
        event.preventDefault();
        const submitButton = taskForm.querySelector('button[type="submit"]');
        submitButton.disabled = true;

        try {
            await sendTaskAction({
                action: "create",
                title: titleInput.value,
                description: descriptionInput.value,
                status: statusInput.value,
                due_date: dueDateInput.value
            });
            closeModal();
            await loadTasks();
        } catch (error) {
            showError(error);
        } finally {
            submitButton.disabled = false;
        }
    }

    function renderTasks() {
        Object.keys(taskLists).forEach(function (status) {
            taskLists[status].replaceChildren();
        });

        tasks.forEach(function (task) {
            const statusName = normalizeStatus(task.status);
            taskLists[statusName].appendChild(createTaskCard(task, statusName));
        });

        updateCounts();
    }

    function createTaskCard(task, statusName) {
        const card = document.createElement("article");
        card.className = "task-card";
        card.draggable = true;
        card.dataset.id = task.task_id;
        card.addEventListener("dragstart", function (event) {
            event.dataTransfer.setData("text/plain", String(task.task_id));
            event.dataTransfer.effectAllowed = "move";
            card.classList.add("is-dragging");
        });
        card.addEventListener("dragend", function () {
            card.classList.remove("is-dragging");
            Object.keys(taskLists).forEach(function (status) {
                taskLists[status].classList.remove("is-drop-target");
            });
        });

        const title = document.createElement("h3");
        title.className = "task-card-title";
        title.textContent = task.title;

        const description = document.createElement("p");
        description.className = "task-card-description";
        description.textContent = task.description || "Personal task";

        const footer = document.createElement("div");
        footer.className = "task-card-footer";

        const status = document.createElement("span");
        status.className = "task-status-label " + statusName;
        status.textContent = statusName === "todo"
            ? "TO DO"
            : statusName === "doing" ? "IN PROGRESS" : "DONE";

        const dueDate = document.createElement("span");
        dueDate.className = "task-card-due-date";
        dueDate.textContent = task.due_date ? formatDueDate(task.due_date) : "";

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "delete-task";
        deleteButton.title = "Delete task";
        deleteButton.setAttribute("aria-label", "Delete " + task.title);
        const icon = document.createElement("i");
        icon.className = "fa-solid fa-trash";
        deleteButton.appendChild(icon);
        deleteButton.addEventListener("click", function () {
            deleteTask(task);
        });

        footer.append(status, dueDate, deleteButton);
        card.append(title, description, footer);
        return card;
    }

    async function updateTaskStatus(task, status) {
        try {
            await sendTaskAction({
                action: "update_status",
                task_id: task.task_id,
                status: status
            });
            await loadTasks();
        } catch (error) {
            showError(error);
        }
    }

    async function deleteTask(task) {
        if (!window.confirm('Delete "' + task.title + '"?')) {
            return;
        }

        try {
            await sendTaskAction({
                action: "delete",
                task_id: task.task_id
            });
            await loadTasks();
        } catch (error) {
            showError(error);
        }
    }

    async function sendTaskAction(payload) {
        const response = await fetch("../backend/personal_tasks.php", {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });
        const data = await readResponse(response);

        if (response.status === 401) {
            window.location.href = "LoginPage.html";
            throw new Error("Please log in to continue.");
        }
        if (!response.ok) {
            throw new Error(data.message || "Could not save task changes.");
        }
        errorMessage.hidden = true;
        return data;
    }

    async function readResponse(response) {
        const responseText = await response.text();
        try {
            return JSON.parse(responseText);
        } catch (error) {
            throw new Error(
                "The server returned an invalid response. Open the app through XAMPP and check that Apache and MySQL are running."
            );
        }
    }

    function normalizeStatus(status) {
        const value = String(status).trim().toLowerCase();
        if (["doing", "in progress", "in_progress"].includes(value)) {
            return "doing";
        }
        if (["done", "complete", "completed"].includes(value)) {
            return "done";
        }
        return "todo";
    }

    function updateCounts() {
        Object.keys(taskLists).forEach(function (status) {
            const count = document.querySelector('[data-count="' + status + '"]');
            count.textContent = tasks.filter(function (task) {
                return normalizeStatus(task.status) === status;
            }).length;
        });
    }

    function formatDueDate(dateValue) {
        return new Intl.DateTimeFormat(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric"
        }).format(new Date(dateValue + "T00:00:00"));
    }

    function showError(error) {
        console.error("Could not update personal tasks:", error);
        errorMessage.textContent = error.message || "Could not update tasks.";
        errorMessage.hidden = false;
    }
});
