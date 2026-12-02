import { useSelector } from "react-redux";
import { Navigate, Outlet } from "react-router-dom";

function AdminRoute() {
  const user = useSelector((store) => store.user.user);

  if (!user) {
    return <Navigate to="/" replace />;
  }

  const allowedRoles = ["ADMIN", "HR"];
  if (!allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <Outlet />;
}

export default AdminRoute;
