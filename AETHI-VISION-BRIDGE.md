# Aethi Vision Agent website handoff

The existing Aethi page now includes Desktop agent at /aethi/#desktop. It uses an explicitly paired, direct browser-to-loopback connection to the updated Windows desktop package supplied separately. Do not use the original Gemini agent's unauthenticated /task endpoint. The desktop package is not embedded in this commit or installed by the site.

- Desktop listens only on 127.0.0.1:8765; validates Host and exact HTTPS Origin (aethexflow.online or live.aethexflow.online). One-time random pairing code expires in 3 minutes; session token expires in 1 hour and is held in tab memory. No browser cookies, D1, public relay, tunnel or website API keys.
- A paired tab can only send a bounded task draft and see its receipt. Desktop owner approves loading a draft and then explicitly presses Run Task. No remote execution, remote screen streaming, model endpoint access, arbitrary command endpoint, or background unattended agent.
- Local model is configured separately in desktop UI; local OpenAI-compatible vision model at numeric loopback /v1. Only desktop sends the screenshot to that local model. Review all actions and close sensitive windows. No guarantee against malicious local software, a compromised trusted origin, or mistakes during approved GUI operations.
- Browser local-network permission/loopback restrictions may prevent direct connection. Use Download task draft and desktop Import task without weakening security.
- No payment changes; no cloud configuration required. Main site integration only: the live subdomain will need this same static page/module deployed from its own project if it does not share main site deployment.
- No application tests, browser pairing verification or deployment performed.
