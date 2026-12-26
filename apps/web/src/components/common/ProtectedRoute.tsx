import { useEffect } from "react";
import { Box, CircularProgress } from "@mui/material";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useMeQuery } from "../../features/auth/authApi";
import {
  clearCredentials,
  setCredentials,
} from "../../features/auth/authSlice";
import { useAppDispatch, useAppSelector } from "../../app/hooks";

interface StoredUser {
  id?: string;
  name?: string;
  username?: string;
  email?: string;
  role?: string;
}

function ProtectedRoute() {
  const dispatch = useAppDispatch();
  const location = useLocation();

  const isAuthenticated = useAppSelector((state) => state.auth.isAuthenticated);

  const token = localStorage.getItem("accessToken");

  const { data, isLoading, isFetching, isError } = useMeQuery(undefined, {
    skip: !token,
  });

  useEffect(() => {
    if (isError) {
      dispatch(clearCredentials());
    }
  }, [isError, dispatch]);

  useEffect(() => {
    if (data?.success && data.data) {
      const storedData = localStorage.getItem("user");

      let storedUser: StoredUser = {};

      try {
        storedUser = storedData ? JSON.parse(storedData) : {};
      } catch {
        storedUser = {};
      }

      const user = {
        id: data.data.userId,
        name: storedUser.name || data.data.username,
        username: data.data.username,
        email: data.data.email || storedUser.email || "",
        role: data.data.role || storedUser.role || "",
      };

      localStorage.setItem("user", JSON.stringify(user));

      dispatch(setCredentials(user));
    }
  }, [data, dispatch]);

  if (!token) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (isError) {
    return <Navigate to="/login" replace />;
  }

  if (isLoading || isFetching || !isAuthenticated) {
    return (
      <Box
        sx={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <CircularProgress />
      </Box>
    );
  }

  return <Outlet />;
}

export default ProtectedRoute;
