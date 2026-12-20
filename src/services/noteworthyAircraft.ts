export interface NoteworthyAircraft {
  registration?: string;
  manufacturer: string;
  model: string;
  category: string;
  reason: string;
  sourceName: string;
  sourceUrl: string;
}

export const noteworthyAircraft: NoteworthyAircraft[] = [];

export function findNoteworthyAircraft(
  registration: string | null,
  manufacturer: string | null,
  model: string | null,
): NoteworthyAircraft | null {
  return (
    noteworthyAircraft.find((entry) => {
      if (
        entry.registration &&
        registration?.toUpperCase() === entry.registration.toUpperCase()
      ) {
        return true;
      }

      return (
        !entry.registration &&
        entry.manufacturer.toLowerCase() === manufacturer?.toLowerCase() &&
        entry.model.toLowerCase() === model?.toLowerCase()
      );
    }) ?? null
  );
}