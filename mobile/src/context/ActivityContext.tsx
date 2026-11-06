import { createContext, useContext, useState, type ReactNode } from "react";

import type { Activity } from "@/types/mqtt";

type ActivityContextValue = {
  /** Activité choisie par l'utilisateur. */
  activity: Activity;
  setActivity: (activity: Activity) => void;
};

const ActivityContext = createContext<ActivityContextValue | null>(null);

/**
 * Partage l'activité choisie entre tous les écrans (accueil, sortie…).
 *
 * Plus tard, changer d'activité publiera aussi le profil de seuils
 * correspondant au boîtier (T5, décision D9).
 */
export function ActivityProvider({ children }: { children: ReactNode }) {
  const [activity, setActivity] = useState<Activity>("run");

  return (
    <ActivityContext.Provider value={{ activity, setActivity }}>
      {children}
    </ActivityContext.Provider>
  );
}

/** Lit l'activité choisie. À utiliser dans un écran sous `ActivityProvider`. */
export function useActivity(): ActivityContextValue {
  const value = useContext(ActivityContext);
  if (value === null) {
    throw new Error("useActivity doit être utilisé à l'intérieur de <ActivityProvider>");
  }
  return value;
}
