import { useSelector } from "react-redux";
import { Navigate, Outlet } from "react-router-dom";

const ProtectedRoute = () => {
  const user = useSelector((store) => store.user.user);

  return user ? <Outlet /> : <Navigate to="/" replace />;
};

export default ProtectedRoute;
