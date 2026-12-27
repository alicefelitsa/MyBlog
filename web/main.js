import "./fonts.css";

if (location.pathname === "/admin") import("./admin.jsx");
else import("./blog.js");
