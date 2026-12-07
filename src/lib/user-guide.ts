/** The user guide PDF the admin uploads at /admin/site. */

/** Kept under Vercel's 4.5 MB request limit, since the PDF is sent in one request. */
export const GUIDE_MAX_BYTES = 4_000_000;

/** Where everyone downloads it. */
export const USER_GUIDE_URL = "/api/user-guide";

/** The name the downloaded file gets. */
export const USER_GUIDE_FILENAME = "Totalio-User-Guide.pdf";

export interface UserGuideInfo {
  /** The file name it was uploaded with */
  name: string;
  size: number;
  updatedAt: string;
  /** Download link; changes with each upload so nobody gets an old cached copy */
  url: string;
}
