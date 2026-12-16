# Aturan project Apex Gym

1. **Font selalu Poppins.** Semua teks di UI memakai Poppins (diatur di `src/app/layout.tsx`, dan `--font-mono` di `globals.css` juga mengarah ke Poppins). Jangan menambah atau memakai font lain, misalnya JetBrains Mono, Plus Jakarta Sans, atau Inter, termasuk untuk label dan angka yang biasanya memakai font mono.

2. **Jangan pernah menjalankan `git commit`.** Ini berlaku juga kalau commit gagal atau kena error dari hook: jangan dicoba ulang, jangan pakai `--no-verify`, dan jangan amend. Laporkan errornya ke user lalu tunggu instruksi. Commit hanya dilakukan kalau user memintanya secara eksplisit. `git push` juga harus ditanyakan dulu.
