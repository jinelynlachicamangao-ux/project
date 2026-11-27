document.addEventListener("DOMContentLoaded", function () {
    const params = new URLSearchParams(window.location.search);
    const projectId = Number(params.get("project_id"));
    const projectTitle = document.getElementById("projectTitle");
    const errorMessage = document.getElementById("kanbanError");
    const noticeMessage = document.getElementById("kanbanNotice");
    const returnButton = document.getElementById("returnBtn");
    const addButton = document.getElementById("addBtn");
    const taskModal = document.getElementById("taskModal");
    const taskForm = document.getElementById("taskForm");
    const taskTitleLabel = document.getElementById("taskTitleLabel");
    const taskTitleInput = document.getElementById("taskTitleInput");
    const taskDescriptionInput = document.getElementById("taskDescInput");
    const taskDueDateInput = document.getElementById("taskDueDateInput");
    const taskAssigneeInput = document.getElementById("taskAssigneeInput");
    const taskStatusInput = document.getElementById("taskStatusInput");
    const taskLists = {
        todo: document.getElementById("todoList"),
        doing: document.getElementById("doingList"),
        done: document.getElementById("doneList")
    };
    const inviteButton = document.getElementById("inviteBtn");
    const inviteModal = document.getElementById("inviteModal");
    const inviteForm = document.getElementById("inviteForm");
    const inviteEmailInput = document.getElementById("inviteEmailInput");
    const membersRow = document.getElementById("membersRow");
    const attachmentModal = document.getElementById("attachmentModal");
    const attachmentTitle = document.getElementById("attachmentTitle");
    const attachmentForm = document.getElementById("attachmentForm");
    const attachmentFiles = document.getElementById("attachmentFiles");
    const attachmentError = document.getElementById("attachmentError");
    const attachmentList = document.getElementById("attachmentList");
    const uploadAttachmentsButton = document.getElementById("uploadAttachmentsBtn");

    let tasks = [];
    let members = [];
    let pendingInvitations = [];
    let isProjectAdmin = false;
    let activeAttachmentTask = null;
    inviteButton.hidden = true;

    function formatMemberName(firstName, lastName) {
        const first = String(firstName || "").trim();
        const last = String(lastName || "").trim();
        if (first.toLowerCase() === last.toLowerCase()) {
            return first;
        }
        return [first, last].filter(Boolean).join(" ");
    }

    returnButton.addEventListener("click", function () {
        window.location.href = "Project.html";
    });
    addButton.addEventListener("click", openTaskModal);
    document.getElementById("cancelBtn").addEventListener("click", closeTaskModal);
    document.getElementById("closeModalBtn").addEventListener("click", closeTaskModal);
    taskModal.addEventListener("click", function (event) {
        if (event.target === taskModal) {
            closeTaskModal();
        }
    });
    taskForm.addEventListener("submit", createTask);
    inviteButton.addEventListener("click", openInviteModal);
    document.getElementById("cancelInviteBtn").addEventListener("click", closeInviteModal);
    document.getElementById("closeInviteModalBtn").addEventListener("click", closeInviteModal);
    inviteModal.addEventListener("click", function (event) {
        if (event.target === inviteModal) {
            closeInviteModal();
        }
    });
    inviteForm.addEventListener("submit", addMember);
    document.getElementById("closeAttachmentsBtn").addEventListener("click", closeAttachments);
    document.getElementById("cancelAttachmentsBtn").addEventListener("click", closeAttachments);
    attachmentModal.addEventListener("click", function (event) {
        if (event.target === attachmentModal) {
            closeAttachments();
        }
    });
    attachmentForm.addEventListener("submit", uploadAttachments);
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            closeTaskModal();
            closeInviteModal();
            closeAttachments();
        }
    });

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

    if (!Number.isInteger(projectId) || projectId < 1) {
        showError(new Error("Open a project from the Projects page to view its task board."));
        addButton.disabled = true;
        return;
    }

    loadProjectTasks();
    renderMembers();

    async function loadProjectTasks() {
        try {
            const response = await fetch(
                "../backend/tasks.php?project_id=" + encodeURIComponent(projectId),
                {
                    credentials: "same-origin",
                    headers: { "Accept": "application/json" }
                }
            );
            const data = await response.json();

            if (response.status === 401) {
                window.location.href = "LoginPage.html";
                return;
            }
            if (!response.ok) {
                throw new Error(data.message || "Could not load this project's tasks.");
            }

            const project = data.projects.find(function (item) {
                return Number(item.project_id) === projectId;
            });
            if (!project) {
                throw new Error("Project not found.");
            }
            if (!Array.isArray(data.pending_invitations)) {
                throw new Error("The server returned invalid invitation data.");
            }

            projectTitle.textContent = project.project_name;
            document.title = project.project_name + " - Kanban - 3D Project Management";
            members = Array.isArray(data.members) ? data.members : [];
            pendingInvitations = data.pending_invitations;
            isProjectAdmin = Number(project.can_manage) === 1;
            inviteButton.hidden = !isProjectAdmin;
            renderMembers();
            renderAssigneeOptions();
            tasks = data.tasks;
            renderTasks();
            errorMessage.hidden = true;
        } catch (error) {
            showError(error);
            renderTasks();
            addButton.disabled = true;
        }
    }

    async function createTask(event) {
        event.preventDefault();
        const submitButton = taskForm.querySelector('button[type="submit"]');
        submitButton.disabled = true;

        try {
            await sendTaskAction({
                action: "create",
                project_id: projectId,
                title: taskTitleInput.value,
                description: taskDescriptionInput.value,
                due_date: taskDueDateInput.value,
                assigned_to: taskAssigneeInput.value,
                status: taskStatusInput.value
            });
            closeTaskModal();
            await loadProjectTasks();
        } catch (error) {
            showError(error);
        } finally {
            submitButton.disabled = false;
        }
    }

    function openTaskModal() {
        taskForm.reset();
        renderAssigneeOptions();
        taskTitleLabel.textContent = "Create a task";
        taskModal.classList.add("show");
        taskModal.setAttribute("aria-hidden", "false");
        taskTitleInput.focus();
    }

    function closeTaskModal() {
        taskModal.classList.remove("show");
        taskModal.setAttribute("aria-hidden", "true");
        taskForm.reset();
    }

    function renderTasks() {
        Object.keys(taskLists).forEach(function (status) {
            taskLists[status].replaceChildren();
        });

        tasks.forEach(function (task) {
            const status = normalizeStatus(task.status);
            taskLists[status].appendChild(createTaskCard(task, status));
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
        description.textContent = task.description || "No description";

        const dueDate = document.createElement("p");
        dueDate.className = "task-card-due-date";
        dueDate.textContent = "Due " + formatDueDate(task.due_date);

        const assignee = document.createElement("p");
        assignee.className = "task-card-assignee";
        assignee.textContent = "Assigned to " + (task.assignee_name || "Project member");

        const footer = document.createElement("div");
        footer.className = "task-card-footer";
        const status = document.createElement("span");
        status.className = "task-status-label " + statusName;
        status.textContent = statusName === "todo"
            ? "TO DO"
            : statusName === "doing" ? "IN PROGRESS" : "DONE";

        const filesButton = document.createElement("button");
        filesButton.type = "button";
        filesButton.className = "task-attachments-button";
        filesButton.setAttribute("aria-label", "Manage files for " + task.title);
        const filesIcon = document.createElement("i");
        filesIcon.className = "fa-solid fa-paperclip";
        filesButton.append(filesIcon, document.createTextNode(" Files"));
        filesButton.addEventListener("click", function () {
            openAttachments(task);
        });

        footer.appendChild(status);
        footer.appendChild(filesButton);
        if (Number(task.can_delete)) {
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
            footer.appendChild(deleteButton);
        }

        card.append(title, description, dueDate, assignee, footer);
        return card;
    }

    function openAttachments(task) {
        activeAttachmentTask = task;
        attachmentTitle.textContent = "Files — " + task.title;
        attachmentError.hidden = true;
        attachmentError.textContent = "";
        attachmentForm.reset();
        attachmentList.replaceChildren();
        attachmentModal.classList.add("show");
        attachmentModal.setAttribute("aria-hidden", "false");
        loadAttachments();
    }

    function closeAttachments() {
        attachmentModal.classList.remove("show");
        attachmentModal.setAttribute("aria-hidden", "true");
        attachmentForm.reset();
        activeAttachmentTask = null;
    }

    async function loadAttachments() {
        if (!activeAttachmentTask) {
            return;
        }

        const taskId = activeAttachmentTask.task_id;
        attachmentList.replaceChildren();
        const loading = document.createElement("p");
        loading.className = "attachment-empty";
        loading.textContent = "Loading files...";
        attachmentList.appendChild(loading);

        try {
            const response = await fetch(
                "../backend/task_attachments.php?task_id=" +
                encodeURIComponent(taskId),
                {
                    credentials: "same-origin",
                    headers: { "Accept": "application/json" }
                }
            );
            const data = await readAttachmentResponse(response);
            if (response.status === 401) {
                window.location.href = "LoginPage.html";
                return;
            }
            if (!response.ok) {
                throw new Error(data.message || "Could not load task files.");
            }
            if (!Array.isArray(data.attachments)) {
                throw new Error("The server returned invalid attachment data.");
            }
            if (!activeAttachmentTask || activeAttachmentTask.task_id !== taskId) {
                return;
            }

            renderAttachments(data.attachments);
            attachmentError.hidden = true;
        } catch (error) {
            if (!activeAttachmentTask || activeAttachmentTask.task_id !== taskId) {
                return;
            }
            showAttachmentError(error);
            attachmentList.replaceChildren();
        }
    }

    function renderAttachments(attachments) {
        attachmentList.replaceChildren();
        if (!attachments.length) {
            const empty = document.createElement("p");
            empty.className = "attachment-empty";
            empty.textContent = "No files attached to this task yet.";
            attachmentList.appendChild(empty);
            return;
        }

        attachments.forEach(function (attachment) {
            const item = document.createElement("article");
            item.className = "attachment-item";

            const details = document.createElement("div");
            details.className = "attachment-details";
            const name = document.createElement("strong");
            name.className = "attachment-name";
            name.textContent = attachment.original_name;
            const meta = document.createElement("span");
            meta.className = "attachment-meta";
            meta.textContent = [
                formatFileSize(attachment.file_size),
                attachment.uploader_name || "Project member",
                formatAttachmentDate(attachment.created_at)
            ].filter(Boolean).join(" · ");
            details.append(name, meta);

            const actions = document.createElement("div");
            actions.className = "attachment-actions";
            if (isPreviewable(attachment.mime_type)) {
                const previewLink = document.createElement("a");
                previewLink.className = "attachment-action";
                previewLink.href =
                    "../backend/task_attachments.php?view=" +
                    encodeURIComponent(attachment.attachment_id);
                previewLink.target = "_blank";
                previewLink.rel = "noopener noreferrer";
                previewLink.textContent = "Preview";
                actions.appendChild(previewLink);
            }

            const downloadLink = document.createElement("a");
            downloadLink.className = "attachment-action";
            downloadLink.href =
                "../backend/task_attachments.php?download=" +
                encodeURIComponent(attachment.attachment_id);
            downloadLink.textContent = "Download";
            actions.appendChild(downloadLink);

            if (Number(attachment.can_delete)) {
                const deleteButton = document.createElement("button");
                deleteButton.type = "button";
                deleteButton.className = "attachment-action attachment-delete";
                deleteButton.textContent = "Delete";
                deleteButton.addEventListener("click", function () {
                    deleteAttachment(attachment, deleteButton);
                });
                actions.appendChild(deleteButton);
            }

            item.append(details, actions);
            attachmentList.appendChild(item);
        });
    }

    async function uploadAttachments(event) {
        event.preventDefault();
        if (!activeAttachmentTask) {
            return;
        }

        const taskId = activeAttachmentTask.task_id;
        const files = Array.from(attachmentFiles.files || []);
        if (!files.length) {
            showAttachmentError(new Error("Choose at least one file to upload."));
            return;
        }

        const formData = new FormData();
        formData.append("task_id", taskId);
        files.forEach(function (file) {
            formData.append("files[]", file);
        });

        uploadAttachmentsButton.disabled = true;
        try {
            const response = await fetch("../backend/task_attachments.php", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Accept": "application/json" },
                body: formData
            });
            const data = await readAttachmentResponse(response);
            if (response.status === 401) {
                window.location.href = "LoginPage.html";
                return;
            }
            if (!response.ok) {
                throw new Error(data.message || "Could not upload task files.");
            }

            if (activeAttachmentTask && activeAttachmentTask.task_id === taskId) {
                attachmentForm.reset();
                await loadAttachments();
            }
        } catch (error) {
            if (activeAttachmentTask && activeAttachmentTask.task_id === taskId) {
                showAttachmentError(error);
            }
        } finally {
            uploadAttachmentsButton.disabled = false;
        }
    }

    async function deleteAttachment(attachment, button) {
        if (!window.confirm('Delete "' + attachment.original_name + '"?')) {
            return;
        }

        const taskId = activeAttachmentTask && activeAttachmentTask.task_id;
        button.disabled = true;
        try {
            const response = await fetch("../backend/task_attachments.php", {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Accept": "application/json",
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    action: "delete",
                    attachment_id: attachment.attachment_id
                })
            });
            const data = await readAttachmentResponse(response);
            if (response.status === 401) {
                window.location.href = "LoginPage.html";
                return;
            }
            if (!response.ok) {
                throw new Error(data.message || "Could not delete this file.");
            }
            if (activeAttachmentTask && activeAttachmentTask.task_id === taskId) {
                await loadAttachments();
            }
        } catch (error) {
            if (activeAttachmentTask && activeAttachmentTask.task_id === taskId) {
                showAttachmentError(error);
            }
            button.disabled = false;
        }
    }

    async function readAttachmentResponse(response) {
        const responseText = await response.text();
        try {
            return JSON.parse(responseText);
        } catch (error) {
            throw new Error("The server returned an invalid attachment response.");
        }
    }

    function isPreviewable(mimeType) {
        return [
            "application/pdf",
            "image/gif",
            "image/jpeg",
            "image/png",
            "image/webp"
        ].includes(mimeType);
    }

    function formatFileSize(value) {
        const bytes = Number(value);
        if (!Number.isFinite(bytes) || bytes < 0) {
            return "";
        }
        return bytes < 1024 * 1024
            ? Math.max(1, Math.round(bytes / 1024)) + " KB"
            : (bytes / (1024 * 1024)).toFixed(1) + " MB";
    }

    function formatAttachmentDate(value) {
        const date = new Date(String(value).replace(" ", "T"));
        return Number.isNaN(date.getTime())
            ? ""
            : new Intl.DateTimeFormat(undefined, {
                dateStyle: "medium"
            }).format(date);
    }

    function showAttachmentError(error) {
        console.error("Could not process task attachments:", error);
        attachmentError.textContent =
            error.message || "Could not process task attachments.";
        attachmentError.hidden = false;
    }

    async function updateTaskStatus(task, status) {
        try {
            await sendTaskAction({
                action: "update_status",
                task_id: task.task_id,
                status: status
            });
            await loadProjectTasks();
        } catch (error) {
            showError(error);
        }
    }

    async function deleteTask(task) {
        if (!window.confirm('Delete "' + task.title + '"? This action cannot be undone.')) {
            return;
        }
        try {
            await sendTaskAction({
                action: "delete",
                task_id: task.task_id
            });
            await loadProjectTasks();
        } catch (error) {
            showError(error);
        }
    }

    async function sendTaskAction(payload) {
        const response = await fetch("../backend/tasks.php", {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });
        const data = await response.json();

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

    function openInviteModal() {
        inviteForm.reset();
        inviteModal.classList.add("show");
        inviteModal.setAttribute("aria-hidden", "false");
        inviteEmailInput.focus();
    }

    function closeInviteModal() {
        inviteModal.classList.remove("show");
        inviteModal.setAttribute("aria-hidden", "true");
        inviteForm.reset();
    }

    async function addMember(event) {
        event.preventDefault();
        const submitButton = inviteForm.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        try {
            const result = await sendProjectAction({
                action: "invite",
                project_id: projectId,
                email: inviteEmailInput.value.trim()
            });
            noticeMessage.textContent = result.message || "Project invitation sent.";
            noticeMessage.hidden = false;
            closeInviteModal();
            await loadProjectTasks();
        } catch (error) {
            showError(error);
        } finally {
            submitButton.disabled = false;
        }
    }

    function renderMembers() {
        membersRow.replaceChildren();
        if (!members.length && !pendingInvitations.length) {
            const empty = document.createElement("span");
            empty.className = "no-members";
            empty.textContent = "No members invited yet.";
            membersRow.appendChild(empty);
        }

        members.forEach(function (member) {
            const chip = document.createElement("div");
            chip.className = "member-chip";
            const avatar = document.createElement("div");
            avatar.className = "member-avatar";
            avatar.textContent = member.email.charAt(0).toUpperCase();
            const info = document.createElement("div");
            info.className = "member-info";
            const email = document.createElement("span");
            email.className = "member-email";
            email.textContent = formatMemberName(member.first_name, member.last_name);
            const role = document.createElement("span");
            role.className = "member-role";
            role.textContent = member.role === "admin" ? "Project admin" : member.email;
            info.append(email, role);
            chip.append(avatar, info);
            membersRow.appendChild(chip);
        });

        pendingInvitations.forEach(function (invitation) {
            const chip = document.createElement("div");
            chip.className = "member-chip pending-invitation";

            const avatar = document.createElement("div");
            avatar.className = "member-avatar";
            avatar.textContent = invitation.email.charAt(0).toUpperCase();

            const info = document.createElement("div");
            info.className = "member-info";
            const name = document.createElement("span");
            name.className = "member-email";
            name.textContent = formatMemberName(invitation.first_name, invitation.last_name);
            const status = document.createElement("span");
            status.className = "member-role";
            status.textContent = "Invitation pending";
            info.append(name, status);

            const resendButton = document.createElement("button");
            resendButton.type = "button";
            resendButton.className = "resend-invite-button";
            resendButton.textContent = "Resend";
            resendButton.title = "Send the project invitation again";
            resendButton.setAttribute(
                "aria-label",
                "Resend project invitation to " + invitation.email
            );
            resendButton.addEventListener("click", function () {
                resendInvitation(invitation, resendButton);
            });

            chip.append(avatar, info, resendButton);
            membersRow.appendChild(chip);
        });
    }

    async function resendInvitation(invitation, button) {
        button.disabled = true;
        try {
            const result = await sendProjectAction({
                action: "invite",
                project_id: projectId,
                email: invitation.email
            });
            noticeMessage.textContent = result.message || "Project invitation sent again.";
            noticeMessage.hidden = false;
            await loadProjectTasks();
        } catch (error) {
            showError(error);
            button.disabled = false;
        }
    }

    function renderAssigneeOptions() {
        taskAssigneeInput.replaceChildren();
        let currentMember = null;
        members.forEach(function (member) {
            const option = document.createElement("option");
            option.value = member.user_id;
            option.textContent = formatMemberName(member.first_name, member.last_name) +
                (member.role === "admin" ? " (admin)" : "");
            taskAssigneeInput.appendChild(option);
            if (Number(member.is_current_user)) {
                currentMember = member;
            }
        });
        taskAssigneeInput.disabled = !isProjectAdmin;
        if (currentMember) {
            taskAssigneeInput.value = String(currentMember.user_id);
        }
    }

    async function sendProjectAction(payload) {
        const response = await fetch("../backend/projects.php", {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Accept": "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });
        const data = await response.json();

        if (response.status === 401) {
            window.location.href = "LoginPage.html";
            throw new Error("Please log in to continue.");
        }
        if (!response.ok) {
            throw new Error(data.message || "Could not update project members.");
        }
        errorMessage.hidden = true;
        return data;
    }

    function formatDueDate(dateValue) {
        if (!dateValue) {
            return "No due date";
        }
        return new Intl.DateTimeFormat(undefined, {
            year: "numeric",
            month: "short",
            day: "numeric",
            timeZone: "UTC"
        }).format(new Date(dateValue + "T00:00:00Z"));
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
            document.querySelector('[data-count="' + status + '"]').textContent =
                tasks.filter(function (task) {
                    return normalizeStatus(task.status) === status;
                }).length;
        });
    }

    function showError(error) {
        console.error("Could not update project tasks:", error);
        errorMessage.textContent = error.message || "Could not update project tasks.";
        errorMessage.hidden = false;
    }
});
