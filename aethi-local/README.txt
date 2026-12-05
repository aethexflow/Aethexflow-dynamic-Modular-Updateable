Aethi Local
===========

Aethi provides multi-turn local chat using an installed Ollama model, and drafts hooks, timed on-screen copy and posting text in Launch draft mode.

Requirements
- Python 3.10 or newer with Tkinter from https://www.python.org/downloads/
- Running Ollama with a local model already installed from https://ollama.com/

Open
1. Extract this ZIP to its own folder.
2. Start Ollama.
3. On Windows, open Start-Aethi.cmd. On a system with Tkinter you can also run
   python3 aethi_local.py in this folder.
4. Select an installed local model and AI assistant or Launch draft mode.
   In AI assistant mode, enter a message and choose Send. Continue with follow-up messages; Aethi keeps the latest conversation turns in context. Use Clear chat to start over.
   For Launch draft, enter a brief, language and clip duration, then choose Send.
5. Review the result. Save result exports the full chat transcript as plain text or the Launch draft as JSON.
6. For Launch draft only, in AethexFlow Clip Launch Kit choose Import Aethi draft to open the JSON.
   Add your footage, check captions against the cut, and export the kit.

This package contains Python source. Aethi sends prompts to Ollama at
127.0.0.1:11434 and saves a draft to the location you pick. Aethi does not
download models or upload media. Use a local model stored on your computer.
