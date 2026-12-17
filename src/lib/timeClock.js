import api from "./api";

// Reloj de asistencia: llamadas a la API y conversión de fechas en la zona horaria
// del negocio (para que "09:00" signifique 9 de la mañana en la sucursal, no en la
// computadora de quien edita).

export const timeClockApi = {
    me: async () => (await api.get("/api/time-clock/me")).data.data,
    clockIn: async () => (await api.post("/api/time-clock/clock-in")).data.data,
    clockOut: async () => (await api.post("/api/time-clock/clock-out")).data.data,
    breakStart: async () => (await api.post("/api/time-clock/break/start")).data.data,
    breakEnd: async () => (await api.post("/api/time-clock/break/end")).data.data,
    employees: async () => (await api.get("/api/time-clock/employees")).data.data,
    entries: async (params) => (await api.get("/api/time-clock/entries", { params })).data,
    summary: async (params) => (await api.get("/api/time-clock/summary", { params })).data,
    setRate: async (userId, hourlyRate) => (await api.patch(`/api/time-clock/rates/${encodeURIComponent(userId)}`, { hourlyRate })).data.data,
    addEntry: async (body) => (await api.post("/api/time-clock/entries", body)).data.data,
    editEntry: async (id, body) => (await api.patch(`/api/time-clock/entries/${encodeURIComponent(id)}`, body)).data.data,
};

function partsInZone(date, timeZone) {
    const fmt = new Intl.DateTimeFormat("en-US", {
        timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    const p = Object.fromEntries(fmt.formatToParts(date).filter((x) => x.type !== "literal").map((x) => [x.type, x.value]));
    return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
}

/** Fecha UTC → "YYYY-MM-DDTHH:mm" en la zona del negocio (para <input type="datetime-local">). */
export function toZonedInput(value, timeZone) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const p = partsInZone(date, timeZone);
    const pad = (n) => String(n).padStart(2, "0");
    return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}

/** "YYYY-MM-DDTHH:mm" en la zona del negocio → Date UTC. */
export function fromZonedInput(text, timeZone) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(text || ""));
    if (!m) return null;
    const wanted = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    // Dos pasadas para ajustar el desfase de la zona (incluye cambio de horario).
    let guess = wanted;
    for (let i = 0; i < 2; i += 1) {
        const p = partsInZone(new Date(guess), timeZone);
        const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi);
        guess += wanted - shown;
    }
    return new Date(guess);
}

/** Lunes de esta semana y hoy, en la zona del negocio (YYYY-MM-DD). */
export function thisWeekRange(timeZone, now = new Date()) {
    const p = partsInZone(now, timeZone);
    const today = new Date(Date.UTC(p.y, p.m - 1, p.d));
    const monday = new Date(today);
    monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
    const ymd = (d) => d.toISOString().slice(0, 10);
    return { from: ymd(monday), to: ymd(today) };
}

export function formatHours(h) {
    const n = Number(h) || 0;
    const hours = Math.floor(n);
    const minutes = Math.round((n - hours) * 60);
    return minutes === 60 ? `${hours + 1}h 00m` : `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

export const CLOCK_ERRORS = {
    ALREADY_CLOCKED_IN: ["Ya tienes una entrada abierta.", "You're already clocked in."],
    NOT_CLOCKED_IN: ["No tienes una entrada abierta.", "You're not clocked in."],
    ALREADY_ON_BREAK: ["Ya estás en descanso.", "You're already on break."],
    NOT_ON_BREAK: ["No estás en descanso.", "You're not on break."],
    REASON_REQUIRED: ["Escribe el motivo (mínimo 5 caracteres).", "Enter a reason (at least 5 characters)."],
    CLOCK_OUT_BEFORE_IN: ["La salida debe ser después de la entrada.", "Clock-out must be after clock-in."],
    CLOCK_IN_IN_FUTURE: ["La entrada no puede estar en el futuro.", "Clock-in can't be in the future."],
    CLOCK_OUT_IN_FUTURE: ["La salida no puede estar en el futuro.", "Clock-out can't be in the future."],
    SHIFT_TOO_LONG: ["Un turno no puede durar más de 24 horas.", "A shift can't be longer than 24 hours."],
    CLOCK_OUT_REQUIRED: ["Indica la hora de salida.", "Enter the clock-out time."],
    INVALID_CLOCK_IN: ["Indica la hora de entrada.", "Enter the clock-in time."],
    RANGE_TOO_LONG: ["El rango máximo es de 62 días.", "The maximum range is 62 days."],
    INVALID_RANGE: ["La fecha inicial no puede ser posterior a la final.", "The start date can't be after the end date."],
    INVALID_RATE: ["Pago por hora no válido.", "Invalid hourly rate."],
};

export function clockError(error, english) {
    const code = error?.response?.data?.code;
    const pair = CLOCK_ERRORS[code];
    if (pair) return english ? pair[1] : pair[0];
    return english ? "Couldn't complete the action. Try again." : "No se pudo completar la acción. Inténtalo de nuevo.";
}
