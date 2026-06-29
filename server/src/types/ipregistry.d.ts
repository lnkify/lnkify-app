declare module "@ipregistry/client" {
  export interface IpregistryTimeZone {
    name: string;
    offset: number;
    id: string;
    abbreviation: string;
  }

  export interface IpregistryLocation {
    region?: { name?: string | null };
    city?: string | null;
    postal?: string | null;
    country?: { name?: string | null; code?: string | null };
    continent?: { code?: string | null; name?: string | null };
  }

  export interface IpregistryData {
    company?: { type?: string | null };
    connection?: { organization?: string | null };
    time_zone?: IpregistryTimeZone;
    location?: IpregistryLocation;
  }

  export interface IpregistryResponse {
    data: IpregistryData;
  }

  export class IpregistryClient {
    constructor(apiKey: string);
    lookup(ip: string): Promise<IpregistryResponse>;
  }
}
