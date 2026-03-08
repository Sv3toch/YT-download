const express = require('express');
const puppeteer = require('puppeteer');
const cors = require('cors');
const { exec, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: ["http://localhost:5173", "http://localhost:5174"],
        methods: ["GET", "POST"]
    }
});

app.use(cors());
app.use(express.json());

const YT_DLP_PATH = 'D:\\yt-dlp\\yt-dlp.exe';
const FFMPEG_PATH = 'C:\\Users\\User\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.WinGet.Source_8wekyb3d8bbwe\\ffmpeg-8.0.1-full_build\\bin\\ffmpeg.exe';
const downloadsDir = path.join(__dirname, 'downloads');

if (!fs.existsSync(downloadsDir)) {
    fs.mkdirSync(downloadsDir);
}

// УНИВЕРСАЛЬНЫЙ ПАРСИНГ
app.get('/api/parse-playlist', async (req, res) => {
    const { url } = req.query;
    if (!url) return res.status(400).json({ error: 'Ссылка пуста' });

    // Обработка одиночного видео через SPAWN (решает проблему с кодировкой)
    if (!url.includes('list=')) {
        let titleData = '';
        // Запускаем напрямую процесс, минуя shell
        const child = spawn(YT_DLP_PATH, ['--get-title', '--encoding', 'utf-8', url]);

        child.stdout.on('data', (data) => {
            titleData += data.toString('utf8');
        });

        child.on('close', (code) => {
            if (code === 0) {
                const title = titleData.trim();
                res.json({
                    success: true,
                    videos: [{ title, link: url }],
                    playlistTitle: 'Single Videos'
                });
            } else {
                res.status(500).json({ success: false, error: 'yt-dlp не смог прочитать видео' });
            }
        });

        child.on('error', (err) => {
            res.status(500).json({ success: false, error: err.message });
        });
        return;
    }

    // Обработка плейлиста через Puppeteer (здесь кодировка всегда UTF-8, так как это браузер)
    let browser;
    try {
        browser = await puppeteer.launch({ headless: "new", args: ['--no-sandbox', '--disable-setuid-sandbox'] });
        const page = await browser.newPage();
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36');
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });

        const playlistTitle = await page.evaluate(() => {
            const titleEl = document.querySelector('ytd-playlist-header-renderer #text.style-scope.yt-formatted-string, h1#title');
            return titleEl ? titleEl.innerText.trim() : 'Playlist';
        });

        const selector = 'ytd-playlist-video-renderer, ytd-playlist-panel-video-renderer';
        await page.waitForSelector(selector, { timeout: 15000 });

        const videos = await page.evaluate(() => {
            const items = Array.from(document.querySelectorAll('ytd-playlist-video-renderer, ytd-playlist-panel-video-renderer'));
            return items.map(item => {
                const titleElement = item.querySelector('#video-title');
                const link = titleElement?.closest('a')?.href || titleElement?.href;
                return {
                    title: titleElement?.innerText?.trim() || 'Без названия',
                    link: link ? link.split('&list=')[0].split('&index=')[0] : ''
                };
            }).filter(v => v.link && v.title !== 'Без названия');
        });

        await browser.close();
        res.json({ success: true, videos, playlistTitle });
    } catch (error) {
        if (browser) await browser.close();
        res.status(500).json({ success: false, error: error.message });
    }
});

// СКАЧИВАНИЕ
app.post('/api/download', async (req, res) => {
    const { links, playlistTitle } = req.body;
    if (!links || !Array.isArray(links)) return res.status(400).send('No links');

    const safeTitle = (playlistTitle || 'Downloaded_Videos').replace(/[<>:"/\\|?*]/g, '');
    const targetDir = path.join(downloadsDir, safeTitle);

    if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
    }

    const startQueue = async (urls) => {
        for (const link of urls) {
            io.emit('status-update', { link, status: 'downloading' });

            await new Promise((resolve) => {
                const command = `"${YT_DLP_PATH}" -f "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best" --ffmpeg-location "${FFMPEG_PATH}" --merge-output-format mp4 --force-overwrites -o "${targetDir}/%(title)s.%(ext)s" ${link}`;

                exec(command, (error) => {
                    io.emit('status-update', { link, status: error ? 'error' : 'completed' });
                    resolve();
                });
            });
        }
    };

    startQueue(links);
    res.json({ success: true, message: 'Очередь запущена' });
});

server.listen(3001, () => console.log('Backend running on port 3001'));