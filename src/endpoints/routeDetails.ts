import type { FastifyInstance, FastifyReply, FastifyRequest, RouteShorthandOptions } from "fastify"
import { addToTimeString, dateToTimeString, getDateFromTimestamp, getGtfsVersion, getServiceDayBoundariesWithPadding, getServiceIds, timeStringDiff, type ServiceDay } from "../utils/schedule.ts";
import sql from "../utils/database.ts";

interface RouteDetailsQuery {
    routeId: string | null,
    date: string
}

interface TripDetails {
    tripId: string;
    headSign: string;
    routeDirection: number;
    scheduledStartTime: string;
    scheduledEndTime: string;
    actualStartTime: string | null;
    actualEndTime: string | null;
    delay: number | null;
    canceled: number | null;
    busId: string | null;
    blockId: string | null;
}

const opts: RouteShorthandOptions = {
  schema: {
    querystring: {
        type: "object",
        properties: {
            routeId: {
                type: "string",
                
            },
            date: {
                type: "string"
            }
        }
    },
  }
}
async function endpoint(request: FastifyRequest<{Querystring: RouteDetailsQuery}>, reply: FastifyReply) {
    const routeId = request.query.routeId!;

    const date = new Date(request.query.date);
    const dayOnlyDate = getDateFromTimestamp(date);
    const gtfsVersion = await getGtfsVersion(dayOnlyDate);
    const serviceIds = await getServiceIds(gtfsVersion, dayOnlyDate);
    const serviceDay = getServiceDayBoundariesWithPadding(dayOnlyDate);

    const trips = await getRouteData(routeId, gtfsVersion, serviceIds, serviceDay, date);

    // Figure out why trips are cancelled for ones that didn't run

    return trips;
}

async function getRouteData(routeId: string, gtfsVersion: number, serviceIds: string[], serviceDay: ServiceDay, date: Date): Promise<TripDetails[]> {
    const blockData = await sql`SELECT block_id, b.trip_id, trip_headsign, route_direction, shape_id, start_time, end_time,
            id as bus_id, actual_start_time, actual_end_time, delay_min,
            (SELECT schedule_relationship FROM canceled c WHERE date = ${date.toLocaleDateString()} AND active = 1 AND trip_id = b.trip_id),
            (SELECT next_stop_id FROM vehicles v WHERE time > ${serviceDay.start}
                AND time < ${serviceDay.end} AND v.trip_id = b.trip_id
                AND v1.id = v.id ORDER BY trip_id, time DESC LIMIT 1),
            (SELECT s1.arrival_time as second_last_stop_time FROM 
                    -- Last two stops
                    (SELECT s.arrival_time, stop_sequence FROM stops s
                        WHERE s.trip_id = b.trip_id AND gtfs_version = ${gtfsVersion}
                        ORDER BY arrival_time desc LIMIT 2) as s1
                -- Only second last stop
                ORDER BY s1.stop_sequence ASC LIMIT 1)
        FROM blocks b 
        LEFT JOIN LATERAL
            (SELECT v.id, v.trip_id FROM vehicles v WHERE time > ${serviceDay.start}
                AND time < ${serviceDay.end} AND v.trip_id = b.trip_id
                AND recorded_timestamp > start_time + interval '5 min' ORDER BY trip_id, time ASC LIMIT 1) as v1 ON b.trip_id = v1.trip_id
        LEFT JOIN LATERAL    
            (SELECT recorded_timestamp as actual_start_time, v.trip_id FROM vehicles v WHERE time > ${serviceDay.start}
                AND time < ${serviceDay.end} AND v.trip_id = b.trip_id 
                AND v1.id = v.id ORDER BY trip_id, time ASC LIMIT 1) as v2 ON b.trip_id = v2.trip_id
        LEFT JOIN LATERAL
            (SELECT recorded_timestamp as actual_end_time, delay_min, v.trip_id FROM vehicles v WHERE time > ${serviceDay.start}
                AND time < ${serviceDay.end} AND v.trip_id = b.trip_id AND next_stop_id IS NOT NULL
                AND v1.id = v.id ORDER BY trip_id, time DESC LIMIT 1) as v3 ON b.trip_id = v3.trip_id
        WHERE gtfs_version = ${gtfsVersion} AND service_id IN ${sql(serviceIds)} AND route_id = ${routeId}
        ORDER BY start_time ASC`;

    const currentDate = new Date();
    return (blockData.map((v) => {
        const isTripOver = !v.next_stop_id 
            || (timeStringDiff(currentDate.toLocaleTimeString(), v.actual_end_time)) > 60 * 30
            || date.toLocaleDateString() !== currentDate.toLocaleDateString();
        let actualEndTime: string | null = (v.actual_end_time && isTripOver)
                ? v.actual_end_time
                : null;
        if (actualEndTime && isTripOver && v.second_last_stop_time && v.end_time) {
            const extraTime = timeStringDiff(v.end_time, v.second_last_stop_time);
            actualEndTime = addToTimeString(actualEndTime, extraTime);
        }
        
        return {
            tripId: v.trip_id as string,
            headSign: v.trip_headsign as string,
            routeDirection: v.route_direction as number,
            shapeId: v.shape_id as string,
            scheduledStartTime: v.start_time as string,
            scheduledEndTime: v.end_time as string,
            actualStartTime: v.actual_start_time ? v.actual_start_time : null,
            actualEndTime,
            delay: v.delay_min as number,
            canceled: v.schedule_relationship,
            busId: v.bus_id as string,
            blockId: v.block_id as string
        };
    }));
}

export function createRouteDetailsEndpoint(server: FastifyInstance) {
    server.get<{Querystring: RouteDetailsQuery}>('/api/routeDetails', opts, endpoint);
}
