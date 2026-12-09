import type { SVGProps } from 'react';

export function ScriptureIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      aria-hidden="true"
      {...props}
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 6.5c-2.3-1.9-5.2-2.2-9-1v12.9c3.8-1.2 6.7-.9 9 1 2.3-1.9 5.2-2.2 9-1V5.5c-3.8-1.2-6.7-.9-9 1Zm0 0v12.9" />
        <path d="M16.6 8.1v5.5m-2-3.7h4M6 9.1c1.2-.1 2.2.1 3 .5M6 12.2c1.2-.1 2.2.1 3 .5" />
      </g>
    </svg>
  );
}

export function RecitationIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      aria-hidden="true"
      {...props}
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M13 20H5.5A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4h9A1.5 1.5 0 0 1 16 5.5V8M7.5 8h5m-5 3.5H11m-3.5 3.5H9" />
        <path d="m12 17-.6 3.2 3.2-.7 6-6a1.9 1.9 0 0 0-2.7-2.7L12 17Zm4.8-5 2.6 2.6" />
      </g>
    </svg>
  );
}

export function QaLibraryIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      aria-hidden="true"
      {...props}
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4.5 4.5h15a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9L6 20v-3.5H4.5A1.5 1.5 0 0 1 3 15V6a1.5 1.5 0 0 1 1.5-1.5Z" />
        <path d="M10 8.5a2.2 2.2 0 1 1 3.3 1.9c-.7.4-1.1.8-1.1 1.4m0 1.9h.01" />
      </g>
    </svg>
  );
}
