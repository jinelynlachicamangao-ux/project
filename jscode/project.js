document.addEventListener("DOMContentLoaded", function () {
    const folderGrid = document.getElementById("folderGrid");
    const projectError = document.getElementById("projectError");
    const projectInvitations = document.getElementById("projectInvitations");
    const projectInvitationList = document.getElementById("projectInvitationList");
    const projectModal = document.getElementById("projectModal");
    const projectForm = document.getElementById("projectForm");
    const projectModalTitle = document.getElementById("projectModalTitle");
    const projectNameInput = document.getElementById("projectNameInput");
    const projectDescriptionInput = document.getElementById("projectDescriptionInput");
    const saveProjectButton = projectForm.querySelector('button[type="submit"]');
    let projects = [];
    let invitations = [];
    let editingProject = null;

    loadProjects();
    projectForm.addEventListener("submit", saveProject);
    document.getElementById("closeProjectModal").addEventListener("click", closeProjectModal);
    document.getElementById("cancelProjectModal").addEventListener("click", closeProjectModal);
    projectModal.addEventListener("click", function (event) {
        if (event.target === projectModal) {
            closeProjectModal();
        }
    });
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            closeProjectModal();
        }
    });

    async function loadProjects() {
        try {
            const response = await fetch("../backend/projects.php", {
                credentials: "same-origin",
                headers: { "Accept": "application/json" }
            });
            const data = await response.json();

            if (response.status === 401) {
                window.location.href = "LoginPage.html";
                return;
            }
            if (!response.ok) {
                throw new Error(data.message || "Could not load projects.");
            }
            if (!Array.isArray(data.projects) || !Array.isArray(data.invitations)) {
                throw new Error("The server returned invalid project data.");
            }

            projects = data.projects;
            invitations = data.invitations;
            projectError.hidden = true;
            renderInvitations();
            renderProjects();
        } catch (error) {
            showError(error);
            folderGrid.replaceChildren();
        }
    }

    function renderProjects() {
        folderGrid.replaceChildren();

        projects.forEach(function (project) {
            folderGrid.appendChild(createProjectCard(project));
        });
        folderGrid.appendChild(createNewProjectCard());
    }

    function renderInvitations() {
        projectInvitationList.replaceChildren();
        projectInvitations.hidden = invitations.length === 0;

        invitations.forEach(function (invitation) {
            const card = document.createElement("article");
            card.className = "project-invitation-card";

            const details = document.createElement("div");
            details.className = "project-invitation-details";
            const name = document.createElement("h3");
            name.textContent = invitation.project_name;
            const description = document.createElement("p");
            description.textContent = invitation.description || "No project details yet.";
            const inviter = document.createElement("span");
            inviter.textContent = "Invited by " + (invitation.admin_name || "Project admin");
            details.append(name, description, inviter);

            const actions = document.createElement("div");
            actions.className = "project-invitation-actions";
            const acceptButton = document.createElement("button");
            acceptButton.type = "button";
            acceptButton.className = "project-save-button";
            acceptButton.textContent = "Accept";
            acceptButton.addEventListener("click", function () {
                respondToInvitation(invitation, "accept-invitation", acceptButton);
            });
            const declineButton = document.createElement("button");
            declineButton.type = "button";
            declineButton.className = "project-cancel-button";
            declineButton.textContent = "Decline";
            declineButton.addEventListener("click", function () {
                respondToInvitation(invitation, "decline-invitation", declineButton);
            });
            actions.append(acceptButton, declineButton);
            card.append(details, actions);
            projectInvitationList.appendChild(card);
        });
    }

    async function respondToInvitation(invitation, action, button) {
        button.disabled = true;
        try {
            await sendProjectAction({
                action: action,
                project_id: invitation.project_id
            });
            await loadProjects();
        } catch (error) {
            showError(error);
            button.disabled = false;
        }
    }

    function createProjectCard(project) {
        const card = document.createElement("article");
        card.className = "folder-card";
        card.dataset.id = project.project_id;

        const icon = document.createElement("div");
        icon.className = "folder-icon";
        const folderIcon = document.createElement("i");
        folderIcon.className = "fa-solid fa-folder";
        icon.appendChild(folderIcon);

        const name = document.createElement("span");
        name.className = "folder-name";
        name.textContent = project.project_name;
        const description = document.createElement("p");
        description.className = "folder-description";
        description.textContent = project.description || "No project details yet.";
        const admin = document.createElement("span");
        admin.className = "folder-admin";
        admin.textContent = "Admin: " + (project.admin_name || "Project creator");

        if (Number(project.can_manage)) {
            const editButton = document.createElement("button");
            editButton.type = "button";
            editButton.className = "folder-edit-details";
            editButton.title = "Edit project details";
            editButton.setAttribute("aria-label", "Edit details for " + project.project_name);
            const editIcon = document.createElement("i");
            editIcon.className = "fa-solid fa-pen";
            editButton.appendChild(editIcon);
            editButton.addEventListener("click", function (event) {
                event.stopPropagation();
                openProjectModal(project);
            });
            card.appendChild(editButton);
        }

        if (Number(project.can_manage)) {
            name.contentEditable = "true";
            name.setAttribute("role", "textbox");
            name.setAttribute("aria-label", "Project name");
            name.addEventListener("click", function (event) {
                event.stopPropagation();
            });
            name.addEventListener("keydown", function (event) {
                if (event.key === "Enter") {
                    event.preventDefault();
                    name.blur();
                } else if (event.key === "Escape") {
                    event.preventDefault();
                    name.textContent = project.project_name;
                    name.blur();
                }
            });
            name.addEventListener("blur", function () {
                renameProject(project, name);
            });

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "folder-delete";
            deleteButton.title = "Delete project";
            deleteButton.setAttribute("aria-label", "Delete " + project.project_name);
            const deleteIcon = document.createElement("i");
            deleteIcon.className = "fa-solid fa-trash";
            deleteButton.appendChild(deleteIcon);
            deleteButton.addEventListener("click", function (event) {
                event.stopPropagation();
                deleteProject(project);
            });
            card.append(icon, name, deleteButton);
        } else {
            card.append(icon, name);
        }
        card.append(description, admin);
        card.addEventListener("click", function () {
            window.location.href =
                "Kaban.html?project_id=" + encodeURIComponent(project.project_id);
        });

        return card;
    }

    function createNewProjectCard() {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "folder-card create-card";
        card.disabled = false;

        const icon = document.createElement("div");
        icon.className = "folder-icon create-icon";
        const plusIcon = document.createElement("i");
        plusIcon.className = "fa-solid fa-plus";
        icon.appendChild(plusIcon);

        const label = document.createElement("span");
        label.textContent = "Create Project";
        card.append(icon, label);
        card.addEventListener("click", function () {
            openProjectModal();
        });
        return card;
    }

    function openProjectModal(project) {
        editingProject = project || null;
        projectForm.reset();
        projectModalTitle.textContent = editingProject ? "Edit project details" : "Create a project";
        saveProjectButton.textContent = editingProject ? "Save details" : "Create project";
        projectNameInput.value = editingProject ? editingProject.project_name : "";
        projectNameInput.readOnly = Boolean(editingProject);
        projectDescriptionInput.value = editingProject ? (editingProject.description || "") : "";
        projectModal.hidden = false;
        projectModal.setAttribute("aria-hidden", "false");
        projectNameInput.focus();
    }

    function closeProjectModal() {
        projectModal.hidden = true;
        projectModal.setAttribute("aria-hidden", "true");
        projectForm.reset();
        projectNameInput.readOnly = false;
        editingProject = null;
    }

    async function saveProject(event) {
        event.preventDefault();
        saveProjectButton.disabled = true;
        try {
            if (editingProject) {
                await sendProjectAction({
                    action: "update-details",
                    project_id: editingProject.project_id,
                    description: projectDescriptionInput.value
                });
                editingProject.description = projectDescriptionInput.value.trim();
            } else {
                const result = await sendProjectAction({
                    action: "create",
                    project_name: projectNameInput.value,
                    description: projectDescriptionInput.value
                });
                projects.unshift(result.project);
            }
            projectError.hidden = true;
            closeProjectModal();
            renderProjects();
        } catch (error) {
            showError(error);
        } finally {
            saveProjectButton.disabled = false;
        }
    }

    async function renameProject(project, nameElement) {
        const newName = nameElement.textContent.trim();
        if (!newName || newName === project.project_name) {
            nameElement.textContent = project.project_name;
            return;
        }

        nameElement.contentEditable = "false";
        try {
            await sendProjectAction({
                action: "rename",
                project_id: project.project_id,
                project_name: newName
            });
            project.project_name = newName;
            nameElement.setAttribute("aria-label", "Project name");
            projectError.hidden = true;
        } catch (error) {
            nameElement.textContent = project.project_name;
            showError(error);
        } finally {
            nameElement.contentEditable = "true";
        }
    }

    async function deleteProject(project) {
        const confirmed = window.confirm(
            'Delete "' + project.project_name + '" and all of its tasks? This cannot be undone.'
        );
        if (!confirmed) {
            return;
        }

        try {
            await sendProjectAction({
                action: "delete",
                project_id: project.project_id
            });
            projects = projects.filter(function (item) {
                return item.project_id !== project.project_id;
            });
            projectError.hidden = true;
            renderProjects();
        } catch (error) {
            showError(error);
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
            throw new Error(data.message || "Could not save project changes.");
        }
        return data;
    }

    function showError(error) {
        console.error("Could not update projects:", error);
        projectError.textContent = error.message || "Could not update projects.";
        projectError.hidden = false;
    }
});
