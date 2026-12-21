import 'axios';

declare module 'axios' {
  export interface AxiosRequestConfig {
    authEpoch?: number;
    skipGlobalErrorToast?: boolean;
    skipAuthReset?: boolean;
  }

  export interface InternalAxiosRequestConfig {
    authEpoch?: number;
    skipGlobalErrorToast?: boolean;
    skipAuthReset?: boolean;
  }
}
