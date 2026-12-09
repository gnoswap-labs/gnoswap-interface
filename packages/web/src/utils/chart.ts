import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";

dayjs.extend(utc);
dayjs.extend(timezone);

export const getLocalizeTime = (date: string | Date) => {
  const localTime = dayjs.utc(date).local();
  return localTime.format("YYYY-MM-DD HH:mm:ss");
};

export const parseDate = (dateString: string, locale?: string) => {
  const date = locale ? dayjs(dateString).local() : dayjs(dateString);
  return date.format("MMM D, YYYY");
};
