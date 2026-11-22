document.addEventListener("DOMContentLoaded", function () {
    const notificationList = document.getElementById("notificationList");
    const notificationError = document.getElementById("notificationError");
    const notificationAccount = document.getElementById("notificationAccount");
    const refreshButton = document.getElementById("refreshNotificationsBtn");
    const markAllButton = document.getElementById("markAllBtn");
    let isLoading = false;

    refreshButton.addEventListener("click", loadNotifications);
    markAllButton.addEventListener("click", function () {
        updateNotifications({ action: "mark_all_read" });
    });
    window.addEventListener("focus", loadNotifications);
    window.setInterval(loadNotifications, 15000);

    loadNotifications();

    async function loadNotifications() {
        if (isLoading) {
            return;
        }
        isLoading = true;

        try {
            const response = await fetch("../backend/notifications.php", {
                credentials: "same-origin",
                cache: "no-store",
                headers: { "Accept": "application/json" }
            });
            const data = await response.json();

            if (response.status === 401) {
                window.location.href = "LoginPage.html";
                return;
            }
            if (!response.ok) {
                throw new Error(data.message || "Could not load notifications.");
            }
            if (!Array.isArray(data.notifications)) {
                throw new Error("The server returned invalid notification data.");
            }
            if (typeof data.account_email !== "string" || !data.account_email) {
                throw new Error("The server did not identify the signed-in account.");
            }

            notificationAccount.textContent = data.account_email;
            notificationError.hidden = true;
            renderNotifications(data.notifications);
        } catch (error) {
            console.error("Could not load notifications:", error);
            notificationError.textContent = error.message || "Could not load notifications.";
            notificationError.hidden = false;
            notificationList.replaceChildren();
        } finally {
            isLoading = false;
        }
    }

    function renderNotifications(notifications) {
        notificationList.replaceChildren();

        if (!notifications.length) {
            const empty = document.createElement("div");
            empty.className = "empty-state";
            empty.textContent = "You're all caught up. No notifications.";
            notificationList.appendChild(empty);
            return;
        }

        notifications.forEach(function (item) {
            notificationList.appendChild(createNotification(item));
        });
    }

    function createNotification(item) {
        const isUnread = Number(item.is_read) !== 1;
        const isPendingInvite =
            item.type === "project_invite" && Number(item.can_respond) === 1;
        const element = document.createElement("article");
        element.className = "notification-item" + (isUnread ? " unread" : "");

        const icon = document.createElement("div");
        icon.className = "notification-icon";
        const iconElement = document.createElement("i");
        iconElement.className = isPendingInvite
            ? "fa-solid fa-user-plus"
            : "fa-solid fa-bell";
        icon.appendChild(iconElement);

        const body = document.createElement("div");
        body.className = "notification-body";
        const text = document.createElement("div");
        text.className = "notification-text";
        text.textContent = item.message || "You have a new notification.";
        body.appendChild(text);

        if (item.project_name && isPendingInvite) {
            const project = document.createElement("div");
            project.className = "notification-project";
            project.textContent = "Project: " + item.project_name;
            body.appendChild(project);
            if (item.inviter_name) {
                const inviter = document.createElement("div");
                inviter.className = "notification-project";
                inviter.textContent = "Invited by " + item.inviter_name;
                body.appendChild(inviter);
            }
        }

        const time = document.createElement("div");
        time.className = "notification-time";
        time.textContent = formatTime(item.created_at);
        body.appendChild(time);

        element.append(icon, body);

        if (isPendingInvite) {
            const actions = document.createElement("div");
            actions.className = "notification-actions";
            actions.append(
                createActionButton(item, "accept_invitation", "Accept", "notification-accept"),
                createActionButton(item, "decline_invitation", "Decline", "notification-decline")
            );
            element.appendChild(actions);
        } else if (isUnread) {
            const markRead = document.createElement("button");
            markRead.type = "button";
            markRead.className = "dismiss-btn";
            markRead.title = "Mark as read";
            markRead.setAttribute("aria-label", "Mark notification as read");
            const dismissIcon = document.createElement("i");
            dismissIcon.className = "fa-solid fa-check";
            markRead.appendChild(dismissIcon);
            markRead.addEventListener("click", function (event) {
                event.stopPropagation();
                updateNotifications({
                    action: "mark_read",
                    notification_id: item.id
                });
            });
            element.appendChild(markRead);
        }

        element.addEventListener("click", function () {
            if (isUnread) {
                updateNotifications({
                    action: "mark_read",
                    notification_id: item.id
                });
            }
        });

        return element;
    }

    function createActionButton(item, action, label, className) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = className;
        button.textContent = label;
        button.addEventListener("click", function (event) {
            event.stopPropagation();
            button.disabled = true;
            updateNotifications({
                action: action,
                notification_id: item.id
            });
        });
        return button;
    }

    async function updateNotifications(payload) {
        try {
            const response = await fetch("../backend/notifications.php", {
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
                return;
            }
            if (!response.ok) {
                throw new Error(data.message || "Could not update notifications.");
            }

            notificationError.hidden = true;
            await loadNotifications();
        } catch (error) {
            console.error("Could not update notifications:", error);
            await loadNotifications();
            notificationError.textContent = error.message || "Could not update notifications.";
            notificationError.hidden = false;
        }
    }

    function formatTime(value) {
        if (!value) {
            return "";
        }

        const date = new Date(String(value).replace(" ", "T"));
        if (Number.isNaN(date.getTime())) {
            return String(value);
        }

        return new Intl.DateTimeFormat(undefined, {
            dateStyle: "medium",
            timeStyle: "short"
        }).format(date);
    }
});
