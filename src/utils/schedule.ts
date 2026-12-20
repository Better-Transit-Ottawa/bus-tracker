import sql from "./database.ts";

interface SerciceIdQuery {
    monday: number[];
    tuesday: number[];
    wednesday: number[];
    thursday: number[];
    friday: number[];
    saturday: number[];
    sunday: number[];
}

export interface ServiceDay {
    start: Date;
    end: Date;
}

export async function getServiceIds(gtfsVersion: number, date: Date): Promise<string[]> {
    const dateString = toDateString(date);
    const query = dateToServiceIdQuery(date);

    const serviceIds = await sql`SELECT service_id FROM calendar WHERE
        monday IN ${sql(query.monday)} AND
        tuesday IN ${sql(query.tuesday)} AND
        wednesday IN ${sql(query.wednesday)} AND
        thursday IN ${sql(query.thursday)} AND
        friday IN ${sql(query.friday)} AND
        saturday IN ${sql(query.saturday)} AND
        sunday IN ${sql(query.sunday)} AND
        start_date <= ${dateString} AND
        end_date >= ${dateString} AND
        gtfs_version = ${gtfsVersion}
    `;
    const serviceIdsExceptions = await sql`SELECT service_id, exception_type
        FROM calendar_dates
        WHERE date = ${dateString} AND gtfs_version = ${gtfsVersion}`;

    const initialServiceIds = new Set<string>(serviceIds.map((row: any) => row.service_id));
    for (const row of serviceIdsExceptions) {
        if (row.exception_type === 1) {
            initialServiceIds.add(row.service_id);
        } else {
            initialServiceIds.delete(row.service_id);
        }
    }

    return Array.from(initialServiceIds);
}

function dateToServiceIdQuery(date: Date): SerciceIdQuery {
    let day = date.getDay();
    return {
        monday: day === 1 ? [1] : [1, 0],
        tuesday: day === 2 ? [1] : [1, 0],
        wednesday: day === 3 ? [1] : [1, 0],
        thursday: day === 4 ? [1] : [1, 0],
        friday: day === 5 ? [1] : [1, 0],
        saturday: day === 6 ? [1] : [1, 0],
        sunday: day === 0 ? [1] : [1, 0],
    };
}

export function toDateString(date: Date): string {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();

    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getDateFromTimestamp(time: Date, roundToPreviousDay = true): Date {
    const year = time.getFullYear();
    const month = time.getMonth();
    let day = time.getDate();
    if (roundToPreviousDay && time.getHours() < 3) {
        day--;
    }

    return new Date(year, month, day);
}

export function getServiceDayBoundariesWithPadding(date: Date): ServiceDay {
    // needs to get to 3 am, being generous for buses running late after 3 AM
    const start = new Date(date.getTime() + 3 * 1000 * 60 * 60);
    const end = new Date(date.getTime() + 29 * 1000 * 60 * 60);

    return { start, end }
}

export async function getGtfsVersion(date: Date): Promise<number> {
    const result = await sql`SELECT version FROM gtfs_versions WHERE import_date <= ${toDateString(date)} ORDER BY import_date DESC LIMIT 1`;

    return result[0]?.version;
}

export function dateToTimeString(date: Date, moreThan24HourTime = true): string {
    let hours = date.getHours();
    const minutes = date.getMinutes();
    const seconds = date.getSeconds();

    if (moreThan24HourTime && hours < 3) {
        hours += 24;
    }

    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

export function timeStringDiff(timeString1: string, timeString2: string): number {
    const hourPart1 = parseInt(timeString1.substring(0, 2));
    const minutePart1 = parseInt(timeString1.substring(3, 5));
    const secondPart1 = parseInt(timeString1.substring(6, 8));

    const hourPart2 = parseInt(timeString2.substring(0, 2));
    const minutePart2 = parseInt(timeString2.substring(3, 5));
    const secondPart2 = parseInt(timeString2.substring(6, 8));

    return (hourPart1 - hourPart2) * 60 * 60 + (minutePart1 - minutePart2) * 60 + (secondPart1 - secondPart2);
}

export function addToTimeString(timeString: string, seconds: number): string {
    let hour = parseInt(timeString.substring(0, 2));
    let minute = parseInt(timeString.substring(3, 5));
    let second = parseInt(timeString.substring(6, 8));

    second += seconds;
    if (second >= 60) {
        minute += Math.floor(second / 60);
        second = second % 60;
    }

    if (minute >= 60) {
        hour += Math.floor(minute / 60);
        minute = minute % 60;
    }

    return `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}:${second.toString().padStart(2, '0')}`;
}

export function timeStringToSeconds(timeString: string): number {
    const hourPart = parseInt(timeString.substring(0, 2));
    const minutePart = parseInt(timeString.substring(3, 5));
    const secondPart = parseInt(timeString.substring(6, 8));

    return hourPart * 60 * 60 + minutePart * 60 + secondPart;
}

export function longTimeStringToSeconds(timeString: string): number {
    const parts = timeString.split(":");
    const hourPart = parseInt(parts[0]!);
    const minutePart = parseInt(parts[1]!);
    const secondPart = parseInt(parts[2]!);

    return hourPart * 60 * 60 + minutePart * 60 + secondPart;
}

export function isBadDataDate(date: Date): boolean {
    return [
        "2026-01-25",
        "2026-02-03",
        "2026-02-21",
        "2026-02-26",
        "2026-04-04",
        "2026-04-10",
        "2026-04-11",
        "2026-04-12",
        "2026-05-14",
        "2026-06-19",
        "2026-06-20",
        "2026-08-10",
        "2026-08-11",
        "2026-08-30",
        "2026-08-31",
        "2026-09-01",
        "2026-09-02",
        "2026-09-03",
        "2026-09-04",
        "2026-09-30",
        "2026-10-01",
        "2026-10-23",
        "2026-10-24",
        "2026-10-25",
        "2026-10-26",
        "2026-10-27",
        "2026-10-30",
        "2026-10-31",
        "2026-11-01",
        "2026-11-13",
        "2026-11-20",
        "2026-11-21",
        "2026-12-15",
        "2026-12-20"
    ].includes(toDateString(date));
}

export function isFutureDate(date: Date): boolean {
    const currentDate = new Date();
    return date.getTime() > getDateFromTimestamp(currentDate).getTime();
}