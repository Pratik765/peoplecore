import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { userAction } from "./store/userSlice";
import { fetchSession } from "./api/authApi";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "./components/Sidebar";
import Navbar from "./components/Navbar";

function App() {
  const dispatch = useDispatch();
  const user = useSelector((store) => store.user);
  const theme = useSelector((store) => store.theme) || "dark";
  const location = useLocation();
  const [checkingSession, setCheckingSession] = useState(true);

  // Sync document root class for Tailwind CSS & theme tokens
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
      root.classList.remove("light");
    } else {
      root.classList.add("light");
      root.classList.remove("dark");
    }
  }, [theme]);

  useEffect(() => {
    localStorage.removeItem("token");
    const controller = new AbortController();

    fetchSession(controller.signal)
      .then((session) => {
        if (!controller.signal.aborted) dispatch(userAction.login(session));
      })
      .catch(() => {
        if (!controller.signal.aborted) dispatch(userAction.logout());
      })
      .finally(() => {
        if (!controller.signal.aborted) setCheckingSession(false);
      });

    return () => controller.abort();
  }, [dispatch]);

  const isAuthPage = ["/", "/signup", "/verify-otp"].includes(location.pathname);
  const isLoggedIn = !!user?.user;
  const showNavAndSidebar = isLoggedIn && !isAuthPage;

  return (
    <div
      className={`min-h-screen transition-colors duration-300 ${
        theme === "light"
          ? "bg-slate-50 text-slate-900"
          : "bg-slate-950 text-slate-100"
      } selection:bg-indigo-500 selection:text-white`}
    >
      {showNavAndSidebar && <Sidebar />}
      <div className={showNavAndSidebar ? "lg:pl-64 transition-all duration-300 flex flex-col min-h-screen" : ""}>
        {showNavAndSidebar && <Navbar />}
        <div className="flex-1">
          {checkingSession ? <p role="status">Checking session…</p> : <Outlet />}
        </div>
      </div>
    </div>
  );
}

export default App;
