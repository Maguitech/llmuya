import type { Child, ActivityGroup } from '../types';

export function getAge(birthDate: string): number {
    const today = new Date();
    const birth = new Date(birthDate);
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return age;
}

/**
 * Devuelve el grupo de actividad que mejor encaja con la edad del niño.
 * Entre los que cubren su edad, prefiere el que tiene más plazas libres.
 * Devuelve null si ninguno cubre su edad.
 */
export function findGroupForChild(
    child: Child,
    groups: ActivityGroup[]
): ActivityGroup | null {
    if (!child.birth_date) return null;
    const age = getAge(child.birth_date);

    const matches = groups.filter(
        (g) => g.age_min != null && g.age_max != null && age >= g.age_min && age <= g.age_max
    );

    if (matches.length === 0) return null;

    return matches.sort((a, b) => {
        const aSlots = (a.max_capacity ?? Infinity) - a.current_enrollment;
        const bSlots = (b.max_capacity ?? Infinity) - b.current_enrollment;
        return bSlots - aSlots;
    })[0];
}
