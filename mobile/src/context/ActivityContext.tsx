import { createContext, useContext, useState, type ReactNode } from "react";

import { activities } from "@/constants/activities";
import type { Activity, Thresholds } from "@/types/mqtt";

type Profiles = Record<Activity, Thresholds>;

type ActivityContextValue = {
  /** Activité choisie par l'utilisateur. */
  activity: Activity;
  setActivity: (activity: Activity) => void;
  /** Profils de seuils en vigueur (valeurs par défaut, éventuellement modifiées). */
  profiles: Profiles;
  /** Remplace le profil d'une activité ; la version est incrémentée automatiquement. */
  updateProfile: (activity: Activity, thresholds: Thresholds) => void;
  /** Revient aux seuils par défaut pour une activité. */
  resetProfile: (activity: Activity) => void;
};

const ActivityContext = createContext<ActivityContextValue | null>(null);

const defaultProfiles: Profiles = {
  run: activities.run.thresholds,
  hike: activities.hike.thresholds,
  fishing: activities.fishing.thresholds,
};

/**
 * Partage entre tous les écrans l'activité choisie et les profils de seuils.
 *
 * Plus tard, changer d'activité ou modifier un profil publiera le profil
 * correspondant au boîtier (T5, décision D9). Les modifications sont pour
 * l'instant perdues au redémarrage de l'app (pas encore de stockage local).
 */
export function ActivityProvider({ children }: { children: ReactNode }) {
  const [activity, setActivity] = useState<Activity>("run");
  const [profiles, setProfiles] = useState<Profiles>(defaultProfiles);

  const updateProfile = (target: Activity, thresholds: Thresholds) => {
    setProfiles((current) => ({
      ...current,
      [target]: { ...thresholds, version: current[target].version + 1 },
    }));
  };

  const resetProfile = (target: Activity) => {
    setProfiles((current) => ({
      ...current,
      [target]: { ...defaultProfiles[target], version: current[target].version + 1 },
    }));
  };

  return (
    <ActivityContext.Provider value={{ activity, setActivity, profiles, updateProfile, resetProfile }}>
      {children}
    </ActivityContext.Provider>
  );
}

/** Lit l'activité choisie et les profils. À utiliser sous `ActivityProvider`. */
export function useActivity(): ActivityContextValue {
  const value = useContext(ActivityContext);
  if (value === null) {
    throw new Error("useActivity doit être utilisé à l'intérieur de <ActivityProvider>");
  }
  return value;
}
