# Pantry Week — household nutrition edition

This is an update to the existing static Pantry Week site, not a new Supabase project.

## Deploy to the existing GitHub / Vercel project

1. Make a backup or branch of your current GitHub repository.
2. Unzip this package. Upload **all files and the api folder** to the root of your existing Pantry Week repository. Overwrite the old index.html. The root should contain index.html, app.js, config.js, nutrition.js, styles.css, vercel.json and api/recipe.js.
3. Commit the changes to the branch deployed by Vercel. Keep the Vercel project on the “Other” framework preset (static site with Node API functions), with the repository root as the root directory. No separate framework, database migration, secret service-role key, or new database needed.
4. After deployment, sign in using the same existing Supabase email and password. Open Settings; Sofia and Lock start with blank, individually editable nutrition targets. Save each profile's targets.
5. Open My week. Existing planned meals retain their grocery quantities as unassigned servings; enter the portions for each person. Assigning servings uses existing unassigned portions first, so allocation alone does not increase grocery quantities.

## Features

- Recipe box, photos in the existing Supabase Storage bucket, tags and search.
- Per-serving calories, protein, carbs, fat, and fiber. Enter values per serving, enter whole-recipe values and divide by yield, or calculate from ingredient weights and editable per-100-g nutrient values.
- The ingredient calculator offers approximate generic food reference values. Select the correct raw/cooked form and use a package label for accuracy. Unrecognized ingredients and missing data are not silently treated as zero. Blank nutrition is unknown, and partial summaries are marked.
- Daily and seven-day planned nutrition totals; individual serving assignments and target comparisons; shared grocery checklist scaled to total portions.
- Recipe URL import: reads supported schema.org Recipe JSON-LD through the authenticated Vercel endpoint at /api/recipe. Verify serving count, nutrition basis, imported content, and photos before saving. Unsupported, dynamic, blocked, or paywalled pages may require manual entry. Imported external photo links can stop working; upload your own photo if needed. Do not use third-party photos or text outside your permitted use.
- Cream background (#FAF7F0), burgundy #601D2D, olive #99992C, sand #EDD5AB, dusty blue #97B2D1.

## Data compatibility

The existing public Supabase browser configuration is in config.js. Keep using the existing pantry table and photos bucket. Existing recipe keys, row IDs, and image paths are preserved. New nutrition fields are inside recipe JSON. Household profiles, targets, and serving assignments are inside the existing week row's JSON; the existing servings field remains the total household servings. Clearing the week does not delete profiles or recipes.

This assumes the same schema and working row-level security/storage policies as your existing app. Two household profiles use the same login, not independent Supabase accounts. Concurrent edits by multiple devices are not merged field-by-field, so avoid editing the same week simultaneously. The old version can read recipe and week basics but does not understand new household assignments, so avoid switching back and editing the same data in the old version.

## Verification

Tested nutrition/serving arithmetic, Recipe JSON-LD parsing including nested sections, address validation for import security, existing weekly serving migration, target persistence serialization, and page rendering logic with mocked data. Live Vercel, Supabase credentials, photos, and third-party website imports have not been tested. Browser-based verification was limited by the environment.
