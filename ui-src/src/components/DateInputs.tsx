import React, { useMemo } from 'react';
import { DatePicker, TimePicker } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';

dayjs.extend(customParseFormat);

export function todayLocal(): string {
  return dayjs().format('YYYY-MM-DD');
}

export function sanitizeDateValue(value?: string): string {
  if (!value) return '';
  const trimmed = value.trim().slice(0, 10);
  if (!trimmed || trimmed === '0000-00-00') return '';
  const parsed = dayjs(trimmed, 'YYYY-MM-DD', true);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD') : '';
}

export function isDueToday(deadline?: string, status?: string, today = todayLocal()): boolean {
  if (['done', 'closed', 'cancel'].includes((status || '').toLowerCase())) {
    return false;
  }
  const dl = (deadline || '').trim();
  if (!dl) return false;
  return dl === '今日' || dl === '今天' || sanitizeDateValue(dl) === today;
}

export function sanitizeTimeValue(value?: string): string | undefined {
  if (!value) return undefined;
  const compact = value.trim().replace(/:/g, '');
  if (!compact || compact === '2400' || compact === '0000') return undefined;
  if (/^\d{4}$/.test(compact)) {
    const hhmm = `${compact.slice(0, 2)}:${compact.slice(2, 4)}`;
    const parsed = dayjs(hhmm, 'HH:mm', true);
    return parsed.isValid() ? parsed.format('HH:mm') : undefined;
  }
  const parsed = dayjs(value.trim(), 'HH:mm', true);
  return parsed.isValid() ? parsed.format('HH:mm') : undefined;
}

export interface StringDatePickerProps {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  allowClear?: boolean;
  style?: React.CSSProperties;
}

export const StringDatePicker: React.FC<StringDatePickerProps> = ({
  value,
  onChange,
  placeholder,
  disabled,
  allowClear = true,
  style,
}) => {
  const parsed = useMemo<Dayjs | null>(() => {
    const clean = sanitizeDateValue(value);
    if (!clean) return null;
    const d = dayjs(clean, 'YYYY-MM-DD', true);
    return d.isValid() ? d : null;
  }, [value]);

  return (
    <DatePicker
      format="YYYY-MM-DD"
      value={parsed}
      onChange={(d) => onChange?.(d ? d.format('YYYY-MM-DD') : '')}
      placeholder={placeholder}
      disabled={disabled}
      allowClear={allowClear}
      style={{ width: '100%', ...style }}
    />
  );
};

export interface StringTimePickerProps {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  allowClear?: boolean;
  minuteStep?: React.ComponentProps<typeof TimePicker>['minuteStep'];
  style?: React.CSSProperties;
}

export const StringTimePicker: React.FC<StringTimePickerProps> = ({
  value,
  onChange,
  placeholder,
  disabled,
  allowClear = true,
  minuteStep = 10,
  style,
}) => {
  const parsed = useMemo<Dayjs | null>(() => {
    const clean = sanitizeTimeValue(value);
    if (!clean) return null;
    const d = dayjs(clean, 'HH:mm', true);
    return d.isValid() ? d : null;
  }, [value]);

  return (
    <TimePicker
      format="HH:mm"
      value={parsed}
      onChange={(d) => onChange?.(d ? d.format('HH:mm') : '')}
      placeholder={placeholder}
      disabled={disabled}
      allowClear={allowClear}
      minuteStep={minuteStep}
      needConfirm={false}
      style={{ width: '100%', ...style }}
    />
  );
};
