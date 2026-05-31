/// <reference types="react" />
/// <reference types="react-dom" />

declare module '*.svg' {
  const content: React.FunctionComponent<React.SVGAttributes<SVGElement>>;
  export default content;
}

// SwiftLaTeX global type
interface Window {
  SwiftLatex?: {
    PdfTeXEngine: new () => {
      loadEngine: () => Promise<void>;
      writeMemFSFile: (name: string, content: string) => Promise<void>;
      compileLaTeX: () => Promise<{ pdf?: Uint8Array; log?: string }>;
      fetchPDF: () => Promise<Uint8Array>;
      setEngineLogHandler?: (handler: (log: string) => void) => void;
    };
  };
}
