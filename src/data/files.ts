import type { FileItem, FileKind, MemberId, Role, Share, TrashItem } from "../types";
import { DAY, GB, HOUR, KB, MB } from "../utils/format";

export const px = (id: number, w = 600, h = 400) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=${h}&w=${w}`;

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const sh = (role: Role, ...ids: MemberId[]): Share[] => ids.map((memberId) => ({ memberId, role }));

let counter = 0;
interface Opts {
  id?: string;
  star?: boolean;
  shares?: Share[];
  opened?: number;
  image?: string;
  link?: FileItem["link"];
  created?: number;
}

function make(
  parentId: string | null,
  name: string,
  kind: FileKind,
  ownerId: MemberId,
  size: number,
  modAgo: number,
  o: Opts = {}
): FileItem {
  counter += 1;
  return {
    id: o.id ?? `file-${counter}`,
    name,
    kind,
    parentId,
    ownerId,
    size,
    modified: ago(modAgo),
    created: ago(o.created ?? modAgo + 40 * DAY),
    lastOpened: o.opened !== undefined ? ago(o.opened) : undefined,
    starred: !!o.star,
    shares: o.shares ?? [],
    link: o.link,
    image: o.image,
  };
}

const folder = (parentId: string | null, id: string, name: string, owner: MemberId, modAgo: number, o: Opts = {}) =>
  make(parentId, name, "folder", owner, 0, modAgo, { ...o, id });

const ALL_EDIT = (...ids: MemberId[]) => sh("edit", ...ids);

export const INITIAL_FILES: FileItem[] = [
  /* ---------- root folders ---------- */
  folder(null, "f-photos", "Family Photos", "alex", 1 * DAY, {
    star: true,
    shares: [...sh("edit", "jamie"), ...sh("view", "taylor", "david")],
    opened: 2 * HOUR,
  }),
  folder(null, "f-school", "School", "jamie", 3 * HOUR, {
    shares: [...sh("edit", "alex"), ...sh("view", "taylor", "david")],
    opened: 5 * HOUR,
  }),
  folder(null, "f-travel", "Travel Plans", "taylor", 2 * DAY, {
    star: true,
    shares: [...ALL_EDIT("alex", "david"), ...sh("view", "jamie")],
    opened: 1 * DAY,
  }),
  folder(null, "f-house", "Household", "david", 5 * DAY, { shares: ALL_EDIT("alex", "taylor") }),
  folder(null, "f-recipes", "Recipes", "taylor", 9 * DAY, {
    star: true,
    shares: ALL_EDIT("alex", "jamie", "david"),
    opened: 3 * DAY,
  }),
  folder(null, "f-docs", "Important Documents", "alex", 12 * DAY, { shares: sh("edit", "taylor"), opened: 4 * DAY }),

  /* ---------- root files ---------- */
  make(null, "Family Budget.xlsx", "xlsx", "alex", 218 * KB, 4 * HOUR, {
    star: true,
    shares: sh("edit", "taylor"),
    opened: 1 * HOUR,
  }),
  make(null, "Summer Vacation.pdf", "pdf", "taylor", 3.8 * MB, 1 * DAY, {
    shares: sh("view", "alex", "jamie", "david"),
    opened: 3 * HOUR,
    link: { url: "https://homeroom.family/s/summer-vacation", access: "view", expires: ago(-14 * DAY), views: 12, enabled: true },
  }),
  make(null, "School Calendar.docx", "docx", "jamie", 96 * KB, 2 * DAY, {
    shares: sh("view", "alex", "taylor", "david"),
    opened: 1 * DAY,
  }),
  make(null, "Home Insurance.pdf", "pdf", "alex", 1.4 * MB, 20 * DAY, { star: true, shares: sh("view", "david"), opened: 8 * DAY }),
  make(null, "Wi-Fi Details.txt", "txt", "alex", 2 * KB, 30 * DAY, {
    shares: sh("view", "taylor", "jamie", "david"),
    opened: 2 * DAY,
    link: { url: "https://homeroom.family/s/wifi-guest", access: "view", expires: ago(-7 * DAY), views: 4, enabled: true },
  }),
  make(null, "Family Reunion.jpg", "image", "alex", 4.6 * MB, 6 * DAY, {
    image: px(19510865),
    shares: sh("view", "taylor", "jamie"),
    opened: 6 * HOUR,
    link: { url: "https://homeroom.family/s/reunion-2025", access: "view", expires: null, views: 31, enabled: true },
  }),
  make(null, "Graduation Day.mp4", "video", "david", 482 * MB, 15 * DAY, {
    image: px(9627786),
    shares: sh("view", "alex", "taylor"),
    opened: 9 * DAY,
  }),
  make(null, "Backup 2024.zip", "zip", "alex", 1.2 * GB, 90 * DAY, {}),

  /* ---------- Family Photos ---------- */
  folder("f-photos", "f-summer", "Summer 2025", "jamie", 21 * DAY, { shares: sh("edit", "alex") }),
  folder("f-photos", "f-xmas", "Christmas 2024", "taylor", 120 * DAY, { shares: sh("view", "alex", "david") }),
  folder("f-photos", "f-bday", "Birthdays", "alex", 70 * DAY, {}),
  make("f-photos", "Picnic in the Park.jpg", "image", "alex", 5.1 * MB, 2 * DAY, { image: px(7669127), opened: 2 * HOUR, star: true }),
  make("f-photos", "Reading on the Blanket.jpg", "image", "jamie", 3.9 * MB, 2 * DAY, { image: px(4127427) }),
  make("f-photos", "Giggles.jpg", "image", "taylor", 4.2 * MB, 2 * DAY, { image: px(8944019) }),
  make("f-photos", "Lake Weekend.mp4", "video", "david", 214 * MB, 46 * DAY, { image: px(41293281) }),

  make("f-summer", "Infinity Pool Sunset.jpg", "image", "jamie", 6.2 * MB, 21 * DAY, { image: px(28408327) }),
  make("f-summer", "Bike on the Beach.jpg", "image", "alex", 4.8 * MB, 21 * DAY, { image: px(210117) }),
  make("f-summer", "Boats at Dusk.jpg", "image", "jamie", 5.5 * MB, 22 * DAY, { image: px(20786537) }),
  make("f-summer", "Coconut Trees.jpg", "image", "alex", 5.0 * MB, 22 * DAY, { image: px(9548239) }),
  make("f-xmas", "Cookie Baking.jpg", "image", "taylor", 3.1 * MB, 120 * DAY, { image: px(8944019) }),
  make("f-xmas", "Gift Wrapping Tips.pdf", "pdf", "taylor", 640 * KB, 125 * DAY),
  make("f-bday", "Birthday Cake.jpg", "image", "alex", 3.7 * MB, 70 * DAY, { image: px(5691261) }),
  make("f-bday", "Party Time.jpg", "image", "alex", 4.0 * MB, 70 * DAY, { image: px(23495684) }),
  make("f-bday", "Party Hat.jpg", "image", "david", 3.3 * MB, 70 * DAY, { image: px(9627786) }),

  /* ---------- School ---------- */
  folder("f-school", "f-homework", "Homework", "jamie", 14 * DAY, {}),
  folder("f-school", "f-reports", "Report Cards", "jamie", 40 * DAY, { shares: sh("view", "alex", "taylor") }),
  make("f-school", "Science Fair Project.pptx", "pptx", "jamie", 8.4 * MB, 3 * HOUR, { shares: sh("edit", "alex"), opened: 3 * HOUR }),
  make("f-school", "Reading List.docx", "docx", "jamie", 44 * KB, 4 * DAY),
  make("f-school", "Class Schedule.pdf", "pdf", "jamie", 212 * KB, 20 * DAY, { star: false, opened: 12 * DAY }),
  make("f-school", "Field Trip Permission.pdf", "pdf", "taylor", 128 * KB, 6 * DAY, { shares: sh("view", "alex") }),
  make("f-reports", "Spring Report - Jamie.pdf", "pdf", "jamie", 302 * KB, 40 * DAY),
  make("f-reports", "Fall Report - Jamie.pdf", "pdf", "jamie", 298 * KB, 160 * DAY),

  /* ---------- Travel Plans ---------- */
  folder("f-travel", "f-italy", "Italy 2026", "taylor", 2 * DAY, { shares: sh("edit", "alex", "david") }),
  make("f-travel", "Packing List.docx", "docx", "taylor", 38 * KB, 2 * DAY, { opened: 1 * DAY }),
  make("f-travel", "Flight Confirmation.pdf", "pdf", "david", 540 * KB, 4 * DAY, { shares: sh("view", "alex", "taylor"), opened: 2 * DAY }),
  make("f-travel", "Hotel Bookings.xlsx", "xlsx", "taylor", 74 * KB, 3 * DAY, { shares: sh("edit", "alex") }),
  make("f-travel", "Lisbon Itinerary.pdf", "pdf", "taylor", 1.1 * MB, 60 * DAY),
  make("f-italy", "Colosseum Tickets.pdf", "pdf", "taylor", 220 * KB, 2 * DAY),
  make("f-italy", "Rental Car Voucher.pdf", "pdf", "david", 180 * KB, 3 * DAY),

  /* ---------- Household ---------- */
  folder("f-house", "f-bills", "Utility Bills", "david", 5 * DAY, {}),
  folder("f-house", "f-manuals", "Appliance Manuals", "david", 200 * DAY, {}),
  make("f-house", "Maintenance Schedule.xlsx", "xlsx", "david", 56 * KB, 5 * DAY, { shares: sh("edit", "alex") }),
  make("f-house", "Mortgage Statement.pdf", "pdf", "david", 890 * KB, 18 * DAY, { shares: sh("view", "alex") }),
  make("f-house", "Garden Layout.jpg", "image", "david", 2.8 * MB, 33 * DAY, { image: px(163915) }),
  make("f-bills", "Electric - May.pdf", "pdf", "david", 142 * KB, 5 * DAY),
  make("f-bills", "Water - May.pdf", "pdf", "david", 98 * KB, 6 * DAY),
  make("f-bills", "Internet - May.pdf", "pdf", "david", 110 * KB, 7 * DAY),
  make("f-manuals", "Dishwasher Manual.pdf", "pdf", "david", 3.2 * MB, 200 * DAY),
  make("f-manuals", "Washer Manual.pdf", "pdf", "david", 4.1 * MB, 200 * DAY),

  /* ---------- Recipes ---------- */
  make("f-recipes", "Grandma's Lasagna.docx", "docx", "taylor", 32 * KB, 9 * DAY, { star: true, opened: 3 * DAY, shares: sh("view", "alex", "jamie", "david") }),
  make("f-recipes", "Sunday Pancakes.pdf", "pdf", "taylor", 420 * KB, 30 * DAY),
  make("f-recipes", "Holiday Cookbook.pdf", "pdf", "alex", 12.6 * MB, 100 * DAY),
  make("f-recipes", "Cookie Night.jpg", "image", "jamie", 3.5 * MB, 45 * DAY, { image: px(8944019) }),
  make("f-recipes", "Weekly Meal Plan.xlsx", "xlsx", "taylor", 48 * KB, 2 * DAY, { opened: 2 * DAY }),

  /* ---------- Important Documents ---------- */
  folder("f-docs", "f-tax", "Tax Returns", "alex", 90 * DAY, {}),
  make("f-docs", "Passports.pdf", "pdf", "alex", 2.4 * MB, 120 * DAY),
  make("f-docs", "Birth Certificates.pdf", "pdf", "alex", 1.9 * MB, 300 * DAY),
  make("f-docs", "Will & Testament.docx", "docx", "alex", 88 * KB, 60 * DAY, { shares: sh("view", "taylor") }),
  make("f-docs", "Vehicle Registration.pdf", "pdf", "david", 310 * KB, 40 * DAY, { shares: sh("view", "alex") }),
  make("f-tax", "2024 Tax Return.pdf", "pdf", "alex", 1.7 * MB, 90 * DAY),
  make("f-tax", "2023 Tax Return.pdf", "pdf", "alex", 1.6 * MB, 450 * DAY),
];

const trashOf = (file: FileItem, originalParentId: string | null, originalPath: string, deletedAgo: number): TrashItem => ({
  file: { ...file, parentId: originalParentId },
  descendants: [],
  originalParentId,
  originalPath,
  deletedAt: ago(deletedAgo),
});

export const INITIAL_TRASH: TrashItem[] = [
  trashOf(make(null, "Old Budget 2022.xlsx", "xlsx", "alex", 164 * KB, 40 * DAY), "f-house", "My Files / Household", 1 * DAY),
  trashOf(make(null, "Blurry Selfie.jpg", "image", "jamie", 2.1 * MB, 10 * DAY, { image: px(8944019, 300, 200) }), "f-photos", "My Files / Family Photos", 2 * DAY),
  trashOf(make(null, "Draft Itinerary.docx", "docx", "taylor", 41 * KB, 20 * DAY), "f-travel", "My Files / Travel Plans", 4 * DAY),
  trashOf(make(null, "Receipt Scan.pdf", "pdf", "david", 760 * KB, 12 * DAY), "f-house", "My Files / Household", 6 * DAY),
  trashOf(make(null, "Untitled Folder", "folder", "alex", 0, 20 * DAY), null, "My Files", 9 * DAY),
  trashOf(make(null, "Holiday Clip.mp4", "video", "david", 96 * MB, 70 * DAY, { image: px(41279733, 300, 200) }), "f-photos", "My Files / Family Photos", 14 * DAY),
];
