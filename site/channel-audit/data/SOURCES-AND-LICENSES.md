# Reused online sources, documentation, provenance and licenses

Checked 2026-09-17. 22 source pointers are **linked**, not copied wholesale. Source links point to official documentation, job task datasets and workflow template directories. The user must not mistake source docs for an API integration or actual tools.

| ID | Source | URL | Reuse / limitations |
|---|---|---|---|
| ONET_TASKS | O*NET 31.0 task statements — occupation tasks | https://www.onetcenter.org/dictionary/31.0/csv/task_statements.html | CC BY 4.0, with O*NET 31.0 / USDOL ETA credit; download dataset separately; U.S. occupation coverage |
| ONET_INDEX | O*NET 31.0 database — tasks, software skills, activities | https://www.onetcenter.org/database.html | CC BY 4.0; source data NOT embedded in this package |
| ONET_LICENSE | O*NET 31.0 database license | https://www.onetcenter.org/license_db.html | Follow source attribution, license and changes notice |
| N8N_WORKFLOWS | n8n official searchable automation workflows | https://n8n.io/workflows/ | Index only; check individual template licensing and dependencies before importing |
| N8N_TEMPLATES | n8n template usage docs | https://docs.n8n.io/build/ways-of-building-workflows/use-templates | Examples not installed or connected; templates require credentials and configuration |
| ZAPIER_USE_CASES | Zapier use-case setup templates | https://help.zapier.com/hc/en-us/sections/34462434231949-Use-case-templates | Documentation link; no wholesale copying |
| MS_POWER | Microsoft Power Automate templates guide | https://learn.microsoft.com/en-us/power-automate/get-started-logic-template | Documentation link; review tenant and license prerequisites |
| GOOGLE_WORKSPACE | Google Workspace cheat sheets across apps | https://support.google.com/a/users/answer/13967034?hl=en | Official guidance link; UI may change |
| GMAIL_GUIDE | Gmail training and help | https://support.google.com/a/users/answer/9259748 | Official guidance; user account access requires OAuth |
| DRIVE_GUIDE | Google Drive cheat sheet | https://support.google.com/a/users/answer/9300017?hl=en | Official guidance; use least-privilege permissions |
| DRIVE_API | Google Drive API reference | https://developers.google.com/workspace/drive/api/reference/rest/v3 | Official REST reference; no credentials included |
| YOUTUBE_API | YouTube Data API reference | https://developers.google.com/youtube/v3/docs | Official APIs; quota/auth requirements apply |
| YOUTUBE_SEARCH | YouTube Data API search/list reference | https://developers.google.com/youtube/v3/docs/search/list | Official reference; account for endpoint quota and result limits |
| YOUTUBE_SCHEDULE | YouTube Studio scheduled publishing help | https://support.google.com/youtube/answer/1270709?hl=en | Official publishing instructions; posting requires owner approval |
| GOOGLE_SEO | Google Search Central SEO starter | https://developers.google.com/search/docs/fundamentals/seo-starter-guide | Official guidelines; SEO cannot guarantee ranking |
| PLAYWRIGHT | Playwright locators | https://playwright.dev/docs/locators | Official testing/navigation best practices; only authorized browser sessions |
| PLAYWRIGHT_WAIT | Playwright auto-wait/actionability | https://playwright.dev/docs/actionability | Official browser automation verification guidance |
| GITHUB_ACTIONS | GitHub Actions quickstart/starter workflows | https://docs.github.com/en/actions/get-started/quickstart | Official CI templates; run only in authorized repository |
| MDN_ACCESS | MDN web accessibility | https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Accessibility | Official web guidance; verify user accessibility separately |
| CANVA_DOCS | Canva Connect Apps API / developer docs | https://www.canva.dev/docs/ | Official developer docs; connector feature availability separately verified |
| FIGMA_DOCS | Figma developer/plugin API docs | https://developers.figma.com/docs/plugins/ | Official developer docs; plugin permissions vary |
| N8N_DOCS | n8n workflows and integrations docs | https://docs.n8n.io/ | Fair-code product; do not copy workflow JSON into commercial app without license review |

## License / provenance rules

1. O*NET 31.0 task statements and data can be downloaded and adapted under CC BY 4.0 **subject to license exceptions**; credit O*NET 31.0 Database and USDOL/ETA, link license and identify modifications. This bundle does not contain O*NET raw dataset.
2. n8n, Zapier and Power Automate pages are discovery references. Do not bulk-copy template JSON, credentials, SDKs or prose into a commercial release without checking each applicable license and terms.
3. Google, YouTube, GitHub, MDN, Figma, Canva and Playwright links remain pointers to official product help; use supported integrations/APIs with correct OAuth, scopes and quotas.
4. A live URL existing today does not mean Aethex has a connected API, valid account, permission, tool executor, or database.
5. Prefer links with stable product/version identifiers; revalidate during implementation and log retrieval date.

## Bulk reuse routes (not imported)

- O*NET 31.0 `task_statements.csv`: 18,838 occupation-specific task statements available at the dictionary link; `software_skills.csv` is the software use taxonomy at https://www.onetcenter.org/dictionary/31.0/csv/software_skills.html.
- O*NET 31.0 `tasks_to_dwas.csv` maps occupational tasks to detailed work activities: https://www.onetcenter.org/dictionary/31.0/csv/tasks_to_dwas.html.
- n8n official workflow directory: https://n8n.io/workflows/ (search by apps, roles and use case); use individual templates only after licensing review.
- Google Workspace official app guides: https://support.google.com/a/users/answer/13967034?hl=en .

Attribution for potential future O*NET data imports: “Includes information from the O*NET 31.0 Database by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA), used under CC BY 4.0. AethexFlow AI modifications are not endorsed or tested by USDOL/ETA.” License: https://creativecommons.org/licenses/by/4.0/ .
