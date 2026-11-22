document.addEventListener("DOMContentLoaded", function () {

    const cancelBtn = document.getElementById("cancelLogoutBtn");
    const confirmBtn = document.getElementById("confirmLogoutBtn");


    cancelBtn.addEventListener("click", function () {

        window.location.href = "Dashboard.html";

    });


    confirmBtn.addEventListener("click", async function () {
        const status = document.getElementById("logoutStatus");
        confirmBtn.disabled = true;

        try {
            const response = await fetch("../backend/logout.php", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Accept": "application/json" }
            });
            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.message || "Unable to log out.");
            }

            localStorage.removeItem("3dProjectTasks");
            window.location.href = "Homapage.html";
        } catch (error) {
            console.error("Logout failed:", error);
            status.textContent = "Could not log out. Please try again.";
            status.hidden = false;
            confirmBtn.disabled = false;
        }
    });

});