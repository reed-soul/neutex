declare module "gltf-validator" {
  export interface ValidatorIssue {
    readonly code: string;
    readonly message: string;
    readonly severity: number;
    readonly pointer?: string;
  }

  export interface ValidatorReport {
    readonly issues: {
      readonly numErrors: number;
      readonly numWarnings: number;
      readonly numInfos: number;
      readonly numHints: number;
      readonly messages: readonly ValidatorIssue[];
    };
  }

  export interface ValidatorOptions {
    readonly uri?: string;
    readonly maxIssues?: number;
    readonly ignoredIssues?: readonly string[];
  }

  export function validateBytes(
    data: Uint8Array,
    options?: ValidatorOptions,
  ): Promise<ValidatorReport>;

  export function validateString(
    json: string,
    options?: ValidatorOptions,
  ): Promise<ValidatorReport>;
}
