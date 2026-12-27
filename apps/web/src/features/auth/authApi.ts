import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";

import type {
  BaseQueryFn,
  FetchArgs,
  FetchBaseQueryError,
} from "@reduxjs/toolkit/query";

import { clearCredentials } from "./authSlice";

interface LoginRequest {
  usernameOrEmail: string;
  password: string;
}

interface User {
  id: string;
  name: string;
  username: string;
  email: string;
  role: string;
}

interface LoginResponse {
  success: boolean;
  message: string;
  data: {
    accessToken: string;
    user: User;
  };
}

interface MeResponse {
  success: boolean;
  data: {
    userId: string;
    username: string;
    email?: string;
    role?: string;
  };
}

interface RefreshResponse {
  success: boolean;
  message: string;
  data: {
    accessToken: string;
  };
}

const baseQuery = fetchBaseQuery({
  baseUrl: "http://localhost:3000",
  credentials: "include",

  prepareHeaders: (headers) => {
    const token = localStorage.getItem("accessToken");

    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    //headers.set("Content-Type", "application/json");

    return headers;
  },
});

let refreshPromise: Promise<string | null> | null = null;

const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  let result = await baseQuery(args, api, extraOptions);

  const requestUrl = typeof args === "string" ? args : args.url;

  if (
    result.error?.status === 401 &&
    !["/auth/login", "/auth/refresh", "/auth/logout"].includes(requestUrl)
  ) {
    if (!refreshPromise) {
      refreshPromise = (async () => {
        const refreshResult = await baseQuery(
          {
            url: "/auth/refresh",
            method: "POST",
          },
          api,
          extraOptions,
        );

        if (refreshResult.data) {
          const refreshData = refreshResult.data as RefreshResponse;

          const newAccessToken = refreshData.data?.accessToken;

          if (newAccessToken) {
            localStorage.setItem("accessToken", newAccessToken);
            return newAccessToken;
          }
        }

        localStorage.removeItem("accessToken");
        localStorage.removeItem("user");
        api.dispatch(clearCredentials());

        return null;
      })();
    }

    const currentRefreshPromise = refreshPromise;
    const newAccessToken = await currentRefreshPromise;

    if (refreshPromise === currentRefreshPromise) {
      refreshPromise = null;
    }

    if (newAccessToken) {
      result = await baseQuery(args, api, extraOptions);
    }
  }

  return result;
};

export const authApi = createApi({
  reducerPath: "authApi",

  baseQuery: baseQueryWithReauth,

  endpoints: (builder) => ({
    login: builder.mutation<LoginResponse, LoginRequest>({
      query: (body) => ({
        url: "/auth/login",
        method: "POST",
        body,
      }),
    }),

    me: builder.query<MeResponse, void>({
      query: () => "/auth/me",
    }),
    logout: builder.mutation<{ success: boolean; message: string }, void>({
      query: () => ({
        url: "/auth/logout",
        method: "POST",
      }),
    }),
  }),
});

export const { useLoginMutation, useMeQuery, useLogoutMutation } = authApi;
