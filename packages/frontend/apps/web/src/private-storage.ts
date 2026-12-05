export interface PrivateStorageUsage {
  bytes: number;
  documents: number;
  attachments: number;
  shares: number;
}

export function formatPrivateStorage(bytes: number) {
  const unit = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let index = 0;
  while (bytes >= 1024 && index < unit.length - 1) {
    bytes /= 1024;
    index++;
  }
  return (index ? bytes.toFixed(1) : String(bytes)) + ' ' + unit[index];
}
