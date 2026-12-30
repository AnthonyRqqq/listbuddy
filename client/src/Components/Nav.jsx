import { Link, useNavigate, useLocation } from "react-router-dom";

import LoginForm from "./Account/LoginForm";
import SignupForm from "./Account/SignupForm";
import Auth from "../lib/auth";

import "./Nav.css";

export default function Nav({ account, setAccount }) {
  const showLogin = account === "login";
  const setShowLogin = value => setAccount(value ? "login" : null);
  const showSignupForm = account === "signup";
  const setShowSignupForm = value => setAccount(value ? "signup" : null);
  const navigate = useNavigate();
  const currentPage = useLocation().pathname;

  const navItems = [

    { label: "My inventory", path: "/lists" },
    { label: "Shared inventory", path: "/lists?shared" },
  ];

  return (
    <>
      <LoginForm
        show={showLogin}
        setShowSignupForm={setShowSignupForm}
        onHide={() => setShowLogin(false)}
      />
      <SignupForm
        show={showSignupForm}
        setShowLogin={setShowLogin}
        onHide={() => setShowSignupForm(false)}
      />
      <nav aria-label="Main navigation"><Link className="brand" to="/">ListBuddy<span>Your things, in order.</span></Link><ul className="nav-menu">
        {/* Link to login page, changes to logout button if user logged in */}
        {!Auth.loggedIn() ? (
          <li className="nav-item">
            <Link
              to={currentPage}
              onClick={() => setShowLogin(true)}
              className={`${
                currentPage === "/login" ? "nav-link active-link" : "nav-link"
              } link-item`}
            >
              Login / Signup
            </Link>
          </li>
        ) : (
          <li className="nav-item">
            <Link
              to="/"
              className={`${
                currentPage === "/" ? "nav-link active-link" : "nav-link"
              } link-item`}
              onClick={() => Auth.logout()}
            >
              Logout
            </Link>
          </li>
        )}
        {Auth.loggedIn() && navItems.map((item, idx) => (
          <li className="nav-item" key={idx}>
            <a
              href={item.path}
              onClick={(e) => {
                e.preventDefault();
                navigate(item.path);
              }}
              className="hover-lighten focus-lighten"
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul></nav>
    </>
  );
}
