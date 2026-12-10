declare module "mammoth" {
  export interface IMammothInput {
    buffer: Buffer;
  }

  export interface IMammothMessage {
    type: string;
    message: string;
  }

  export interface IMammothHtmlResult {
    value: string;
    messages: IMammothMessage[];
  }

  export function convertToHtml(input: IMammothInput): Promise<IMammothHtmlResult>;
}
