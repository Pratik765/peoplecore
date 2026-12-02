import { useSelector } from "react-redux";

export const useAuth = () => {
  const reduxUser = useSelector((store) => store.user);
  const user = reduxUser?.user || null;
  const role = user?.role || "EMPLOYEE";

  return {
    user,
    role,
    userId: user?._id || user?.id || "",
    userName: user?.name || "User",
    userEmail: user?.email || "",
    isLoggedIn: !!user,
    isAdmin: role === "ADMIN",
    isHR: role === "ADMIN" || role === "HR",
  };
};

export default useAuth;
