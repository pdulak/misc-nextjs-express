export interface User {
  id: number;
  name: string;
  email: string;
  permissions: string[];
}

export interface UserDetail {
  id: number;
  name: string;
  email: string;
  is_active: boolean;
  createdAt: string;
  permissions: string[];
}

export interface PermissionItem {
  id: number;
  name: string;
  code: string;
}

export interface FeatureFlags {
  registrationActive: boolean;
  forgotPasswordActive: boolean;
}

export interface BloodPressureRecord {
  id: number;
  userId: number;
  /** Owner display name (shown to admins) */
  author: string | null;
  dateTime: string;
  systolic: number;
  diastolic: number;
  pulse: number;
  weight: number;
  createdAt: string;
  updatedAt: string;
}

export interface MusicSheet {
  id: number;
  uuid: string;
  /** Owner or admin - computed by the backend */
  canEdit?: boolean;
  title: string;
  contents: string;
  createdAt: string;
  updatedAt: string;
}

export interface MusicSheetListItem extends MusicSheet {
  userId: number;
  author: string | null;
  views30: number;
  viewsTotal: number;
  /** Views per calendar day for the last 30 days, oldest first */
  viewsDaily: number[];
}

export interface MusicContents {
  allVoices: string;
  voices: never[];
}
