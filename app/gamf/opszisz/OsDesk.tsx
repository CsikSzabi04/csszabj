"use client";

import sections from "../../data/opszisz-questions.json";
import { buildBank } from "../desk/build";
import Desk from "../desk/Desk";

// The bank ships once in the bundle; the book (questions with the key) and the tests are both built
// from it here instead of sending the 240 questions twice in the page payload.
const { book, tests } = buildBank(sections as Parameters<typeof buildBank>[0]);

export default function OsDesk() {
  return <Desk book={book} tests={tests} />;
}
