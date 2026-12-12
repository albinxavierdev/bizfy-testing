import { computed, ref } from "vue";
import { loginBodySchema, meAnswerSchema, okAnswerSchema } from "@shared/api";
import type { IUser } from "@shared/api";
import { roleAllows } from "@shared/access";
import type { TAccess } from "@shared/access";
import { api, ApiError } from "./api";

const currentUser = ref<IUser | undefined>(undefined);
const loaded = ref(false);

export function useAuth() {
  return {
    user: computed(() => currentUser.value),
    loaded: computed(() => loaded.value),
    can: (level: TAccess): boolean => {
      if (level === "open") {
        return true;
      }
      return currentUser.value ? roleAllows(currentUser.value.role, level) : false;
    },
  };
}

export async function loadSession(): Promise<void> {
  try {
    currentUser.value = (await api("GET", "/api/auth/me", meAnswerSchema)).user;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) {
      throw error;
    }
    currentUser.value = undefined;
  }
  loaded.value = true;
}

export async function signIn(email: string, password: string): Promise<void> {
  const body = loginBodySchema.parse({ email, password });
  currentUser.value = (await api("POST", "/api/auth/login", meAnswerSchema, body)).user;
}

export async function signOut(): Promise<void> {
  await api("POST", "/api/auth/logout", okAnswerSchema, {});
  currentUser.value = undefined;
}
