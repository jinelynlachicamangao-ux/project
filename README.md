# 3D - Drag, Drop, Done

## Project Management Application

A modern, intuitive project management application designed to help teams organize, track, and complete tasks efficiently.

---

(All of this is not final)

## 📋 Features

### Core Features
- **Dashboard** - Overview of all projects, tasks, and progress at a glance
- **Kanban Board** - Visual task management with drag-and-drop functionality
- **Project Management** - Create and manage multiple projects
- **Task Management** - Track and organize tasks across projects
- **Calendar View** - Timeline view of all tasks and deadlines
- **Activity Log** - Track all project activity and changes
- **Notifications** - Stay updated with important project events
- **Settings** - Customize your workspace and preferences

### Technical Features
- ✅ Modern semantic HTML5
- ✅ Responsive design (mobile, tablet, desktop)
- ✅ Clean, maintainable CSS styling
- ✅ User-friendly interface
- ✅ Frame-based navigation system
- ✅ Professional login system

---

## 🚀 Getting Started

### Prerequisites
- XAMPP with Apache and MySQL
- A modern web browser (Chrome, Firefox, Safari, Edge)
- PHP with PDO MySQL and a MySQL server to use signup and login

### Installation

1. This workspace is linked into `C:\xampp\htdocs\project`, so you can keep editing it here.
2. Open the XAMPP Control Panel and start **Apache** and **MySQL**.
3. Open `http://localhost/phpmyadmin`, select **Import**, and import `backend/schema.sql`.
4. If your MySQL credentials differ from XAMPP's defaults, update `backend/database.php`.
5. Visit `http://localhost/project/`, or in VS Code run **Terminal → Run Task → Run on XAMPP**. The root `index.php` opens the homepage.

Run the app through this XAMPP URL so PHP authentication and sessions work. Do not open the HTML files directly or use a static GitHub-hosted page; signup, login, project/task data, and logout require the local PHP/MySQL backend. Signup stores a password hash and requires a unique email address. Personal Tasks are private and stored separately through `backend/personal_tasks.php`; cooperative project tasks remain attached to projects through `backend/tasks.php`. The project creator is the admin and can invite existing active accounts; invitees accept or decline from Notifications or their Projects page before gaining access. Admins can resend pending invitations from the project task board, refreshing the member's in-app notification. Admins can assign dated tasks to project members, who can view their assigned tasks and deadlines in the task list and calendar. Project changes and project-task changes are recorded in `activity_logs`.

For databases created before notification-based project invitations, run `backend/notification_invites_migration.sql` once to add notification type and project-reference columns.

Personal Tasks are private to the signed-in user and do not belong to a project. Tasks created in a cooperative project stay attached to that project and remain separate from the personal task board.

---

## 📁 Project Structure

```
3D-project-management/
├── index.php           # XAMPP entry point
├── Pages/              # Application pages, including the homepage
├── backend/            # PHP authentication and MySQL schema
├── css/                # Stylesheets
├── jscode/             # Page scripts
└── README.md           # This file
```

### File Descriptions

| File | Purpose |
|------|---------|
| `index.html` | Main application wrapper with navigation and frame structure |
| `LoginPage.html` | Authentication page with login form and social login options |
| `Dashboard.html` | Main dashboard showing project statistics and overview |
| `Kaban.html` | Kanban board for visual task management (To Do, In Progress, Done) |
| `styles.css` | Comprehensive styling with responsive design |
| `README.md` | Documentation (this file) |

---

## 🎨 Design & Styling

### Color Scheme
- **Primary Color**: #667eea (Purple-Blue)
- **Secondary Color**: #3498db (Sky Blue)
- **Sidebar**: #b8b3b3 (Taupe)
- **Background**: #f5f5f5 (Light Gray)
- **Cards**: #ffffff (White)

### Responsive Breakpoints
- **Desktop**: 1200px and above (full layout)
- **Tablet**: 768px - 1199px (adjusted grid)
- **Mobile**: Below 768px (stacked layout)

### Typography
- **Font Family**: System fonts (Segoe UI, Roboto, Helvetica)
- **Headings**: Sans-serif, bold weight
- **Body Text**: Regular weight for readability

---

## 📖 How to Use

### Navigation
1. Use the left sidebar to navigate between sections
2. Click on any menu item to load that page in the main content area
3. The active page is highlighted in the navigation

### Dashboard
- View key metrics: To Do, In Progress, Done, and Overdue tasks
- See project progress at a glance
- Check current date and share options

### Kanban Board
- Organize tasks in three columns: To Do, In Progress, Done
- Drag and drop tasks between columns (when fully implemented)
- Click "+ Add Task" to create new tasks
- Filter tasks by project

### Login
- Enter your username and password
- Use "Remember me" to stay logged in
- Login via Google or GitHub for quick access

---

## 🔧 Customization

### Changing Colors
Edit the color values in `styles.css`:
```css
/* Example: Change primary color */
button.primary {
    background-color: #your-color-here;
}
```

### Adding New Pages
1. Create a new HTML file with semantic structure
2. Link it in the navigation menu in `index.html`
3. Use the existing `styles.css` for consistent styling

### Modifying Navigation
Edit the `<nav>` section in `index.html` to add or remove menu items:
```html
<li class="nav-item">
    <a href="your-page.html" target="content">Your Page</a>
</li>
```

---

## ✅ To Work On

### Reliability
- [x] Fix null-reference errors in `jscode/dashboard.js`.
- [x] Connect dashboard search to the rendered project, task, deadline, and activity items.
- [x] Add safe checks around optional dashboard controls and sidebar elements.
- [ ] Add error handling for invalid or corrupted `localStorage` data.

### Navigation and Layout
- [ ] Choose one navigation architecture: a shared iframe shell or independent pages with their own sidebar.
- [ ] Prevent duplicate sidebars when pages are loaded inside `index.html`.
- [ ] Fix active sidebar states for Notifications, Settings, and Logout.
- [ ] Remove the invalid `sidebar.html` stylesheet reference from `calendar.html`.
- [ ] Use a local web server when testing pages that load `sidebar.html` with `fetch()`.

### Authentication and Data
- [x] Replace the demo login and signup forms with real backend authentication.
- [x] Connect dashboard data, task creation, and task completion to MySQL.
- [x] Connect project management, Personal Tasks, and project Kanban tasks to MySQL.
- [ ] Connect the password visibility buttons to the password inputs.
- [ ] Avoid using `localStorage.clear()` when deleting account data.
- [ ] Replace unsafe `innerHTML` usage for notification content with sanitized or text-only rendering.
- [ ] Replace wildcard `postMessage` targets with a trusted origin.

### Accessibility and Quality
- [ ] Add labels, IDs, and names to all login and signup form fields.
- [ ] Replace clickable `<span>` elements with accessible buttons.
- [ ] Add accessible labels to icon-only buttons.
- [ ] Replace hardcoded dates with current or stored project dates.
- [ ] Add automated checks for broken links, missing assets, and JavaScript runtime errors.

### Documentation
- [ ] Update this README to match the current `Pages/`, `css/`, and `jscode/` folders.
- [ ] Update outdated instructions such as “Remember me” and the old root-level file structure.
- [ ] Consider renaming `Homapage.html` to `Homepage.html` and `Kaban.html` to `Kanban.html`.

---

## 🚀 Future Enhancements

- [ ] Implement drag-and-drop functionality for Kanban board
- [ ] Connect calendar data to MySQL
- [ ] Real user authentication
- [ ] Real-time notifications
- [ ] Advanced task filtering and search
- [ ] Team collaboration features
- [ ] Custom project templates
- [ ] Task dependencies
- [ ] Time tracking integration

---

## 🛠️ Technology Stack

- **Frontend**: HTML5, CSS3, JavaScript
- **Layout**: Semantic HTML with Flexbox/Grid
- **Browser Compatibility**: All modern browsers (IE11+ with fallbacks)

---

## 📝 Recent Improvements (v2.0)

### Code Quality
- ✅ Replaced deprecated `<font>` tags with semantic HTML
- ✅ Removed table-based layouts for Flexbox/Grid
- ✅ Updated inline styles to external CSS
- ✅ Added proper semantic HTML5 elements

### UI/UX
- ✅ Modern gradient colors and shadows
- ✅ Smooth transitions and hover effects
- ✅ Better visual hierarchy
- ✅ Responsive mobile design
- ✅ Professional card-based layouts

### Documentation
- ✅ Comprehensive README
- ✅ Code comments and structure
- ✅ Clear file organization

---

## 📄 License

This project is provided as-is for educational and commercial use.

---

## 🤝 Contributing

Contributions are welcome! To contribute:
1. Create a new branch for your feature
2. Make your improvements
3. Test thoroughly
4. Submit a pull request with a clear description

---

## 📞 Support

For issues, questions, or suggestions, please:
- Open an issue in the repository
- Review the documentation
- Check existing issues for solutions

---

## 👤 Author

Created as a modern project management solution.

**Last Updated**: September 2026  
**Version**: 2.0

---

## 📊 Performance

- **Page Load**: < 1 second (no external dependencies)
- **Responsive**: Works on all screen sizes
- **Accessibility**: WCAG 2.1 compliant colors and contrast

---

## ✅ Checklist for New Users

- [ ] Download or clone the repository
- [ ] Open `index.html` in your browser
- [ ] Explore the Dashboard
- [ ] Check the Kanban Board
- [ ] Customize colors if desired
- [ ] Add your own projects and tasks

Enjoy using 3D - Drag, Drop, Done! 🚀