import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

const socket = io('http://localhost:3001');

interface Video {
    title: string;
    link: string;
}

type DownloadStatus = 'idle' | 'waiting' | 'downloading' | 'completed' | 'error';

function App() {
    const [playlistUrl, setPlaylistUrl] = useState('');
    const [videoUrl, setVideoUrl] = useState('');
    const [videos, setVideos] = useState<Video[]>([]);
    const [playlistTitle, setPlaylistTitle] = useState('');
    const [loading, setLoading] = useState(false);
    const [selectedLinks, setSelectedLinks] = useState<string[]>([]);
    const [statuses, setStatuses] = useState<Record<string, DownloadStatus>>({});

    useEffect(() => {
        socket.on('status-update', (data: { link: string, status: DownloadStatus }) => {
            setStatuses(prev => ({ ...prev, [data.link]: data.status }));
        });
        return () => {
            socket.off('status-update');
        };
    }, []);

    const handleParse = async (targetUrl: string) => {
        if (!targetUrl) return;
        setLoading(true);
        setVideos([]);
        setSelectedLinks([]);
        setStatuses({});
        setPlaylistTitle('');

        try {
            const response = await fetch(`http://localhost:3001/api/parse-playlist?url=${encodeURIComponent(targetUrl)}`);
            const data = await response.json();
            if (data.success) {
                setVideos(data.videos);
                setPlaylistTitle(data.playlistTitle);
                if (data.videos.length === 1) {
                    setSelectedLinks([data.videos[0].link]);
                }
            } else {
                alert('Ошибка: ' + data.error);
            }
        } catch (err) {
            console.error('Ошибка:', err);
        } finally {
            setLoading(false);
        }
    };

    const toggleSelect = (link: string) => {
        setSelectedLinks(prev =>
            prev.includes(link) ? prev.filter(l => l !== link) : [...prev, link]
        );
    };

    const toggleSelectAll = () => {
        if (videos.length === selectedLinks.length) {
            setSelectedLinks([]);
        } else {
            setSelectedLinks(videos.map(v => v.link));
        }
    };

    const handleDownload = async () => {
        if (selectedLinks.length === 0) return;

        const initialStatuses = { ...statuses };
        selectedLinks.forEach(link => { initialStatuses[link] = 'waiting'; });
        setStatuses(initialStatuses);

        try {
            await fetch('http://localhost:3001/api/download', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ links: selectedLinks, playlistTitle }),
            });
        } catch (err) {
            alert('Ошибка связи с сервером');
        }
    };

    const StatusBadge = ({ link }: { link: string }) => {
        const s = statuses[link] || 'idle';
        switch (s) {
            case 'waiting': return <span style={{ color: '#666' }}>⌛ Ожидает</span>;
            case 'downloading': return <span style={{ color: '#007bff', fontWeight: 'bold' }}>🎬 Качается...</span>;
            case 'completed': return <span style={{ color: '#28a745', fontWeight: 'bold' }}>✅ Готово</span>;
            case 'error': return <span style={{ color: '#dc3545' }}>❌ Ошибка</span>;
            default: return <span style={{ color: '#524646' }}>—</span>;
        }
    };

    return (
        <div style={{ padding: '40px', maxWidth: '1000px', margin: '0 auto', fontFamily: 'sans-serif' }}>
            <h1 style={{ textAlign: 'center', color: '#333' }}>YouTube Downloader Pro</h1>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '30px' }}>
                <div style={{ padding: '20px', backgroundColor: '#a46a6a', borderRadius: '12px', border: '1px solid #ddd' }}>
                    <label style={{ display: 'block', marginBottom: '10px', fontWeight: 'bold' }}>📁 Ссылка на плейлист:</label>
                    <div style={{ display: 'flex', gap: '10px' }}>
                        <input
                            type="text"
                            placeholder="https://..."
                            value={playlistUrl}
                            onChange={(e) => setPlaylistUrl(e.target.value)}
                            style={{ flex: 1, padding: '10px', borderRadius: '6px', border: '1px solid #ccc' }}
                        />
                        <button onClick={() => handleParse(playlistUrl)} disabled={loading} style={{ padding: '10px 15px', borderRadius: '6px', cursor: 'pointer' }}>
                            Найти
                        </button>
                    </div>
                </div>

                <div style={{ padding: '20px', backgroundColor: '#a96d6d', borderRadius: '12px', border: '1px solid #ddd' }}>
                    <label style={{ display: 'block', marginBottom: '10px', fontWeight: 'bold' }}>🎥 Одиночное видео:</label>
                    <div style={{ display: 'flex', gap: '10px' }}>
                        <input
                            type="text"
                            placeholder="https://..."
                            value={videoUrl}
                            onChange={(e) => setVideoUrl(e.target.value)}
                            style={{ flex: 1, padding: '10px', borderRadius: '6px', border: '1px solid #ccc' }}
                        />
                        <button onClick={() => handleParse(videoUrl)} disabled={loading} style={{ padding: '10px 15px', borderRadius: '6px', cursor: 'pointer' }}>
                            Найти
                        </button>
                    </div>
                </div>
            </div>

            {loading && <div style={{ textAlign: 'center', margin: '20px' }}>⏳ Поиск информации о видео...</div>}

            {playlistTitle && <h3 style={{color: '#d5cfcf', backgroundColor: '#624343', padding: '10px', borderRadius: '6px'}}>
                {playlistTitle === 'Single Videos' ? '🎯 Одиночное видео' : `📚 Плейлист: ${playlistTitle}`}
            </h3>}

            {videos.length > 0 && (
                <>
                    <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '20px', boxShadow: '0 2px 5px rgba(0,0,0,0.1)' }}>
                        <thead>
                        <tr style={{ backgroundColor: '#3b4e64', color: 'white' }}>
                            <th style={{ padding: '12px', border: '1px solid #ddd', textAlign: 'left' }}>Название</th>
                            <th style={{ padding: '12px', border: '1px solid #ddd', textAlign: 'center' }}>Статус</th>
                            <th style={{ padding: '12px', border: '1px solid #ddd', width: '80px', textAlign: 'center' }}>Выбор</th>
                        </tr>
                        </thead>
                        <tbody>
                        {videos.map((video, index) => (
                            <tr key={index} style={{ backgroundColor: index % 2 === 0 ? '#312624' : '#4a883e' }}>
                                <td style={{ padding: '10px', border: '1px solid #ddd' }}>{video.title}</td>
                                <td style={{ padding: '10px', border: '1px solid #ddd', textAlign: 'center' }}>
                                    <StatusBadge link={video.link} />
                                </td>
                                <td style={{ padding: '10px', border: '1px solid #ddd', textAlign: 'center' }}>
                                    <input
                                        type="checkbox"
                                        checked={selectedLinks.includes(video.link)}
                                        onChange={() => toggleSelect(video.link)}
                                        style={{ cursor: 'pointer' }}
                                    />
                                </td>
                            </tr>
                        ))}
                        </tbody>
                    </table>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <button onClick={toggleSelectAll} style={{ padding: '10px 20px', cursor: 'pointer', borderRadius: '6px' }}>
                            {selectedLinks.length === videos.length ? 'Снять все' : 'Выбрать все'}
                        </button>
                        <button
                            onClick={handleDownload}
                            disabled={selectedLinks.length === 0}
                            style={{
                                backgroundColor: selectedLinks.length === 0 ? '#ccc' : '#28a745',
                                color: 'white',
                                padding: '12px 30px',
                                border: 'none',
                                borderRadius: '6px',
                                cursor: selectedLinks.length === 0 ? 'default' : 'pointer',
                                fontWeight: 'bold'
                            }}
                        >
                            Скачать выбранные ({selectedLinks.length})
                        </button>
                    </div>
                </>
            )}
        </div>
    );
}

export default App;