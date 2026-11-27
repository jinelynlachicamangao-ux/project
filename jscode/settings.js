document.addEventListener("DOMContentLoaded", function () {

    const STORAGE_KEY = "3dUserSettings";
    const SETTINGS_API = "../backend/settings.php";

    const settingsForm = document.getElementById("settingsForm");
    const saveStatus = document.getElementById("saveStatus");
    const viewProfileBtn = document.getElementById("viewProfileBtn");

    const emailInput = document.getElementById("emailInput");
    const nameInput = document.getElementById("nameInput");
    const displayNameInput = document.getElementById("displayNameInput");
    const jobTitleInput = document.getElementById("jobTitleInput");
    const phoneInput = document.getElementById("phoneInput");
    const timezoneInput = document.getElementById("timezoneInput");
    const genderInput = document.getElementById("genderInput");
    const dobInput = document.getElementById("dobInput");

    const emailToggle = document.getElementById("emailToggle");
    const reminderToggle = document.getElementById("reminderToggle");
    const summaryToggle = document.getElementById("summaryToggle");

    const currentPasswordInput = document.getElementById("currentPasswordInput");
    const newPasswordInput = document.getElementById("newPasswordInput");
    const confirmPasswordInput = document.getElementById("confirmPasswordInput");
    const passwordMessage = document.getElementById("passwordMessage");

    const themeOptions = document.querySelectorAll(".theme-option");
    const deleteAccountBtn = document.getElementById("deleteAccountBtn");

    const avatarInput = document.getElementById("avatarInput");
    const avatarPreview = document.getElementById("avatarPreview");
    const removeAvatarBtn = document.getElementById("removeAvatarBtn");

    const coverInput = document.getElementById("coverInput");
    const coverPreview = document.getElementById("coverPreview");
    const removeCoverBtn = document.getElementById("removeCoverBtn");

    const navLinks = document.querySelectorAll(".settings-nav .nav-link");
    const sections = document.querySelectorAll(".settings-card[id]");

    const defaultSettings = {
        name: "",
        displayName: "",
        email: "",
        jobTitle: "",
        phone: "",
        timezone: "Asia/Manila",
        gender: "",
        dob: "",
        avatarDataUrl: "",
        coverDataUrl: "",
        emailNotifications: true,
        deadlineReminders: true,
        weeklySummary: false
    };

    let settings = Object.assign({}, defaultSettings);
    let saveStatusTimer;

    function setSaveStatus(message, type) {
        saveStatus.textContent = message;
        saveStatus.classList.toggle("error", type === "error");
        saveStatus.classList.add("show");

        window.clearTimeout(saveStatusTimer);
        if (type !== "error") {
            saveStatusTimer = window.setTimeout(function () {
                saveStatus.classList.remove("show");
            }, 2500);
        }
    }

    function readLocalSettings() {
        let stored;

        try {
            stored = localStorage.getItem(STORAGE_KEY);
        } catch (error) {
            console.error("Could not read local settings:", error);
            setSaveStatus("This browser cannot access saved device settings.", "error");
            return;
        }

        if (!stored) {
            return;
        }

        try {
            const parsed = JSON.parse(stored);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
                throw new Error("Saved settings have an invalid format.");
            }
            settings = Object.assign({}, defaultSettings, parsed);
        } catch (error) {
            console.error("Could not parse saved settings:", error);
            setSaveStatus("Saved device settings could not be read. Save to replace them.", "error");
        }
    }

    async function requestSettings(method, payload) {
        const options = {
            method: method,
            credentials: "same-origin",
            cache: "no-store",
            headers: {
                "Accept": "application/json"
            }
        };

        if (payload) {
            options.headers["Content-Type"] = "application/json";
            options.body = JSON.stringify(payload);
        }

        const response = await fetch(SETTINGS_API, options);
        let data;

        try {
            data = await response.json();
        } catch (error) {
            throw new Error("The settings service returned an invalid response.");
        }

        if (!data || typeof data !== "object" || Array.isArray(data)) {
            throw new Error("The settings service returned an invalid response.");
        }

        if (!response.ok) {
            throw new Error(
                typeof data.message === "string" && data.message
                    ? data.message
                    : "Could not update your settings."
            );
        }

        return data;
    }

    function highlightActiveTheme() {
        const current = window.ThreeDTheme ? window.ThreeDTheme.get() : "system";

        themeOptions.forEach(function (option) {
            option.classList.toggle(
                "active",
                option.dataset.themeValue === current
            );
        });
    }

    themeOptions.forEach(function (option) {
        option.addEventListener("click", function () {
            const value = option.dataset.themeValue;

            if (!window.ThreeDTheme) {
                setSaveStatus("Theme settings are unavailable.", "error");
                return;
            }

            window.ThreeDTheme.set(value);
            highlightActiveTheme();
            setSaveStatus("Theme saved on this device.");
        });
    });

    highlightActiveTheme();

    navLinks.forEach(function (link) {
        link.addEventListener("click", function (event) {
            event.preventDefault();

            const target = document.getElementById(link.dataset.target);
            if (target) {
                target.scrollIntoView({ behavior: "smooth", block: "start" });
            }
        });
    });

    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) {
                    return;
                }

                navLinks.forEach(function (link) {
                    link.classList.toggle(
                        "active",
                        link.dataset.target === entry.target.id
                    );
                });
            });
        }, { rootMargin: "-20% 0px -70% 0px", threshold: 0 });

        sections.forEach(function (section) {
            observer.observe(section);
        });
    }

    function setPreviewImage(previewEl, dataUrl) {
        if (dataUrl) {
            previewEl.style.backgroundImage = "url(" + dataUrl + ")";
            previewEl.classList.add("has-image");
        } else {
            previewEl.style.backgroundImage = "";
            previewEl.classList.remove("has-image");
        }
    }

    function readImageFile(input, minimumWidth, minimumHeight, onSuccess) {
        const file = input.files[0];
        if (!file) {
            return;
        }

        if (!file.type.startsWith("image/")) {
            setSaveStatus("Choose a valid image file.", "error");
            input.value = "";
            return;
        }

        if (file.size > 10 * 1024 * 1024) {
            setSaveStatus("Images must be smaller than 10 MB.", "error");
            input.value = "";
            return;
        }

        const reader = new FileReader();

        reader.onerror = function () {
            setSaveStatus("The selected image could not be read.", "error");
        };

        reader.onload = function () {
            const image = new Image();

            image.onerror = function () {
                setSaveStatus("The selected file is not a readable image.", "error");
            };

            image.onload = function () {
                if (image.width < minimumWidth || image.height < minimumHeight) {
                    setSaveStatus(
                        "Image must be at least " + minimumWidth + " by " + minimumHeight + " pixels.",
                        "error"
                    );
                    input.value = "";
                    return;
                }

                const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
                const canvas = document.createElement("canvas");
                canvas.width = Math.round(image.width * scale);
                canvas.height = Math.round(image.height * scale);

                const context = canvas.getContext("2d");
                if (!context) {
                    setSaveStatus("The selected image could not be processed.", "error");
                    input.value = "";
                    return;
                }

                context.fillStyle = "#ffffff";
                context.fillRect(0, 0, canvas.width, canvas.height);
                context.drawImage(image, 0, 0, canvas.width, canvas.height);

                try {
                    onSuccess(canvas.toDataURL("image/jpeg", 0.82));
                } catch (error) {
                    console.error("Could not process selected image:", error);
                    setSaveStatus("The selected image could not be processed.", "error");
                    input.value = "";
                }
            };

            image.src = String(reader.result);
        };

        reader.readAsDataURL(file);
    }

    avatarInput.addEventListener("change", function () {
        readImageFile(avatarInput, 400, 400, function (dataUrl) {
            settings.avatarDataUrl = dataUrl;
            setPreviewImage(avatarPreview, dataUrl);
        });
    });

    removeAvatarBtn.addEventListener("click", function () {
        settings.avatarDataUrl = "";
        avatarInput.value = "";
        setPreviewImage(avatarPreview, "");
    });

    coverInput.addEventListener("change", function () {
        readImageFile(coverInput, 1200, 300, function (dataUrl) {
            settings.coverDataUrl = dataUrl;
            setPreviewImage(coverPreview, dataUrl);
        });
    });

    removeCoverBtn.addEventListener("click", function () {
        settings.coverDataUrl = "";
        coverInput.value = "";
        setPreviewImage(coverPreview, "");
    });

    function applyLocalSettings() {
        displayNameInput.value = settings.displayName;
        jobTitleInput.value = settings.jobTitle;
        phoneInput.value = settings.phone;
        timezoneInput.value = settings.timezone || defaultSettings.timezone;
        genderInput.value = settings.gender;
        emailToggle.checked = settings.emailNotifications;
        reminderToggle.checked = settings.deadlineReminders;
        summaryToggle.checked = settings.weeklySummary;
        setPreviewImage(avatarPreview, settings.avatarDataUrl);
        setPreviewImage(coverPreview, settings.coverDataUrl);
    }

    async function loadAccountSettings() {
        try {
            const data = await requestSettings("GET");
            if (!data.profile) {
                throw new Error("The settings service returned incomplete profile data.");
            }

            const profile = data.profile;
            nameInput.value = [profile.first_name, profile.last_name]
                .filter(Boolean)
                .join(" ");
            emailInput.value = profile.email || "";
            dobInput.value = profile.date_of_birth || "";
        } catch (error) {
            console.error("Could not load account settings:", error);
            setSaveStatus(error.message, "error");
        }
    }

    settingsForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const fullName = nameInput.value.trim();
        if (!fullName) {
            setSaveStatus("Enter your full name.", "error");
            nameInput.focus();
            return;
        }

        const nameParts = fullName.split(/\s+/);
        const firstName = nameParts.shift();
        const lastName = nameParts.join(" ");

        const passwordFields = [
            currentPasswordInput.value,
            newPasswordInput.value,
            confirmPasswordInput.value
        ];
        const wantsPasswordChange = passwordFields.some(Boolean);

        if (wantsPasswordChange) {
            if (passwordFields.some(function (value) { return !value; })) {
                showPasswordMessage("Fill in all three password fields.", "error");
                return;
            }

            if (newPasswordInput.value.length < 8) {
                showPasswordMessage("New password must be at least 8 characters.", "error");
                return;
            }

            if (newPasswordInput.value !== confirmPasswordInput.value) {
                showPasswordMessage("New passwords do not match.", "error");
                return;
            }
        }

        setSaveStatus("Saving...");

        try {
            await requestSettings("POST", {
                action: "save",
                first_name: firstName,
                last_name: lastName,
                date_of_birth: dobInput.value,
                current_password: currentPasswordInput.value,
                new_password: newPasswordInput.value,
                confirm_password: confirmPasswordInput.value
            });
        } catch (error) {
            console.error("Could not save account settings:", error);
            setSaveStatus(error.message, "error");
            if (wantsPasswordChange) {
                showPasswordMessage(error.message, "error");
            }
            return;
        }

        settings = Object.assign({}, settings, {
            name: fullName,
            displayName: displayNameInput.value.trim(),
            email: emailInput.value,
            jobTitle: jobTitleInput.value.trim(),
            phone: phoneInput.value.trim(),
            timezone: timezoneInput.value,
            gender: genderInput.value,
            dob: dobInput.value,
            emailNotifications: emailToggle.checked,
            deadlineReminders: reminderToggle.checked,
            weeklySummary: summaryToggle.checked
        });

        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
        } catch (error) {
            console.error("Account details saved, but device settings could not be stored:", error);
            setSaveStatus("Account details saved, but device settings could not be stored.", "error");
            if (wantsPasswordChange) {
                clearPasswordFields();
                showPasswordMessage("Password updated.", "success");
            }
            return;
        }

        if (wantsPasswordChange) {
            clearPasswordFields();
            showPasswordMessage("Password updated.", "success");
        }

        setSaveStatus("Saved");
    });

    function clearPasswordFields() {
        currentPasswordInput.value = "";
        newPasswordInput.value = "";
        confirmPasswordInput.value = "";
    }

    if (viewProfileBtn) {
        viewProfileBtn.addEventListener("click", function () {
            document.getElementById("personal-details").scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        });
    }

    function showPasswordMessage(text, type) {
        passwordMessage.textContent = text;
        passwordMessage.className = "field-message " + type;
    }

    deleteAccountBtn.addEventListener("click", async function () {
        const confirmed = window.confirm(
            "This permanently deletes your account and its projects, tasks, and data. This cannot be undone. Continue?"
        );

        if (!confirmed) {
            return;
        }

        const password = window.prompt("Enter your current password to confirm account deletion.");
        if (password === null || password === "") {
            return;
        }

        setSaveStatus("Deleting account...");

        try {
            await requestSettings("POST", {
                action: "delete_account",
                password: password
            });
        } catch (error) {
            console.error("Could not delete account:", error);
            setSaveStatus(error.message, "error");
            return;
        }

        try {
            localStorage.removeItem(STORAGE_KEY);
        } catch (error) {
            console.error("Could not clear local profile settings:", error);
        }

        window.location.href = "Homapage.html";
    });

    readLocalSettings();
    applyLocalSettings();
    loadAccountSettings();

});
