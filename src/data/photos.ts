import type { Album, Photo } from "../types";
import { DAY } from "../utils/format";

const d = (days: number, hour = 14) => {
  const x = new Date(Date.now() - days * DAY);
  x.setHours(hour, 20, 0, 0);
  return x.toISOString();
};

export const PHOTOS: Photo[] = [
  { id: "p1", imgId: 7669127, title: "Picnic in the Park", date: d(2, 13), addedAt: d(2, 18), albumId: "a-picnic", ownerId: "alex", place: "Riverside Park", w: 1200, h: 800 },
  { id: "p2", imgId: 4127427, title: "Reading on the Blanket", date: d(2, 15), addedAt: d(2, 18), albumId: "a-picnic", ownerId: "jamie", place: "Riverside Park", w: 1200, h: 800 },
  { id: "p3", imgId: 8944019, title: "Giggles at the Picnic", date: d(2, 16), addedAt: d(1, 9), albumId: "a-picnic", ownerId: "taylor", place: "Riverside Park", w: 1200, h: 800 },
  { id: "p4", imgId: 19510865, title: "Family Reunion", date: d(6, 18), addedAt: d(5, 10), albumId: "a-picnic", ownerId: "alex", place: "Grandpa's Meadow", w: 1200, h: 800 },
  { id: "p5", imgId: 28408327, title: "Infinity Pool Sunset", date: d(21, 19), addedAt: d(20, 8), albumId: "a-beach", ownerId: "jamie", place: "Maldives Resort", w: 1200, h: 800 },
  { id: "p6", imgId: 210117, title: "Bike on the Beach", date: d(21, 18), addedAt: d(20, 8), albumId: "a-beach", ownerId: "alex", place: "Sandy Cove", w: 1200, h: 800 },
  { id: "p7", imgId: 20786537, title: "Boats at Dusk", date: d(22, 18), addedAt: d(20, 8), albumId: "a-beach", ownerId: "jamie", place: "Cumuruxatiba", w: 1200, h: 800 },
  { id: "p8", imgId: 9548239, title: "Coconut Trees", date: d(22, 11), addedAt: d(20, 8), albumId: "a-beach", ownerId: "david", place: "Sandy Cove", w: 1200, h: 800 },
  { id: "p9", imgId: 163915, title: "Foggy Lakes", date: d(45, 9), addedAt: d(44, 8), albumId: "a-mountain", ownerId: "david", place: "Lake District", w: 1200, h: 800 },
  { id: "p10", imgId: 40822942, title: "Alpine Lake", date: d(46, 12), addedAt: d(44, 8), albumId: "a-mountain", ownerId: "alex", place: "Sierra Nevada", w: 1200, h: 800 },
  { id: "p11", imgId: 41279733, title: "Tasman Mountains", date: d(46, 15), addedAt: d(44, 8), albumId: "a-mountain", ownerId: "taylor", place: "Tasman Region", w: 1200, h: 800 },
  { id: "p12", imgId: 41293281, title: "Lake Reflection", date: d(47, 8), addedAt: d(44, 8), albumId: "a-mountain", ownerId: "taylor", place: "Tasman Region", w: 1200, h: 800 },
  { id: "p13", imgId: 5691261, title: "Birthday Cake", date: d(70, 17), addedAt: d(69, 8), albumId: "a-birthdays", ownerId: "alex", place: "Home", w: 1200, h: 800 },
  { id: "p14", imgId: 23495684, title: "Party Time", date: d(70, 18), addedAt: d(69, 8), albumId: "a-birthdays", ownerId: "alex", place: "Home", w: 1200, h: 800 },
  { id: "p15", imgId: 9627786, title: "Party Hat Smiles", date: d(70, 19), addedAt: d(69, 8), albumId: "a-birthdays", ownerId: "david", place: "Home", w: 1200, h: 800 },
];

export const ALBUMS: Album[] = [
  { id: "a-picnic", title: "Family Picnics", description: "Sunny afternoons and reunions", coverId: "p1" },
  { id: "a-beach", title: "Beach Getaway", description: "Sand, sunsets and sunscreen", coverId: "p5" },
  { id: "a-mountain", title: "Mountain Weekend", description: "Lakes, fog and fresh air", coverId: "p11" },
  { id: "a-birthdays", title: "Birthdays", description: "Cakes, candles and party hats", coverId: "p13" },
];

export const INITIAL_PHOTO_FAVS = ["p4", "p5", "p11"];

export const photoUrl = (p: Photo, w = 600, h = 420) =>
  `https://images.pexels.com/photos/${p.imgId}/pexels-photo-${p.imgId}.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=${h}&w=${w}`;
