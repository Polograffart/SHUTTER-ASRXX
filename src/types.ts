export interface FileMetadata {
  id: string;
  filename: string;
  file: File;
  previewUrl: string;
  status: 'pending' | 'processing' | 'completed' | 'error';
  description?: string;
  keywords?: string;
  category?: string;
  editorial: 'yes' | 'no';
  matureContent: 'yes' | 'no';
  illustration: 'yes' | 'no';
  error?: string;
}

export const SHUTTERSTOCK_CATEGORIES = [
  "Business",
  "Technology",
  "Nature",
  "People",
  "Food",
  "Travel",
  "Health",
  "Education",
  "Backgrounds"
];
