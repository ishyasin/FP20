# Vendor libraries

Third-party code the site uses, served from this folder so nothing is loaded from outside sites.

| File | Library | Version | Used by | Licence |
|---|---|---|---|---|
| `supabase.min.js` | @supabase/supabase-js (UMD build) | 2.120.1 | every page | MIT (`LICENSE-supabase-js.txt`) |
| `read-excel-file.min.js` | read-excel-file (browser bundle) | 5.8.8 | developer.html (ward import) | MIT (`LICENSE-read-excel-file.txt`) |

To update one, replace the file with the same build of a newer version, update this table, and test the pages that use it.
