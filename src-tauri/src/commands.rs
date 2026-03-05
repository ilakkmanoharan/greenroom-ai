use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use tauri::AppHandle;
use uuid::Uuid;

#[derive(Serialize)]
pub struct GreetReply {
    pub message: String,
}

#[tauri::command]
pub fn greet(name: &str) -> Result<GreetReply, String> {
    Ok(GreetReply {
        message: format!("Hello, {}! Greenroom AI is running.", name),
    })
}

fn get_db_path(app_handle: &AppHandle) -> Result<std::path::PathBuf, String> {
    let app_dir = app_handle.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&app_dir).map_err(|e| e.to_string())?;
    Ok(app_dir.join("greenroom.db"))
}

/// Initialize local SQLite DB for transcripts, notes, and knowledge bank.
#[tauri::command]
pub fn db_init(app_handle: tauri::AppHandle) -> Result<(), String> {
    let db_path = get_db_path(&app_handle)?;
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| e.to_string())?;

    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS documents (
            id INTEGER PRIMARY KEY,
            path TEXT NOT NULL,
            kind TEXT NOT NULL,
            title TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS document_chunks (
            id INTEGER PRIMARY KEY,
            document_id INTEGER NOT NULL,
            chunk_index INTEGER NOT NULL,
            content TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            FOREIGN KEY (document_id) REFERENCES documents(id)
        );
        CREATE TABLE IF NOT EXISTS transcript_segments (
            id INTEGER PRIMARY KEY,
            meeting_id TEXT NOT NULL,
            start_ms INTEGER NOT NULL,
            end_ms INTEGER NOT NULL,
            text TEXT NOT NULL,
            speaker TEXT,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS meetings (
            id TEXT PRIMARY KEY,
            title TEXT,
            started_at INTEGER NOT NULL,
            ended_at INTEGER,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY,
            meeting_id TEXT NOT NULL,
            kind TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            FOREIGN KEY (meeting_id) REFERENCES meetings(id)
        );
        ",
    )
    .map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub fn start_meeting(app_handle: AppHandle) -> Result<String, String> {
    let id = Uuid::new_v4().to_string();
    let db_path = get_db_path(&app_handle)?;
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| e.to_string())?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;
    conn.execute(
        "INSERT INTO meetings (id, title, started_at, ended_at, created_at) VALUES (?1, ?2, ?3, NULL, ?4)",
        rusqlite::params![&id, "", now, now],
    )
    .map_err(|e| e.to_string())?;
    Ok(id)
}

#[tauri::command]
pub fn end_meeting(app_handle: AppHandle, meeting_id: String) -> Result<(), String> {
    let db_path = get_db_path(&app_handle)?;
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| e.to_string())?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;
    conn.execute(
        "UPDATE meetings SET ended_at = ?1 WHERE id = ?2",
        rusqlite::params![now, meeting_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Serialize, Deserialize)]
pub struct TranscriptSegmentPayload {
    pub id: i64,
    pub meeting_id: String,
    pub start_ms: i64,
    pub end_ms: i64,
    pub text: String,
    pub speaker: Option<String>,
}

/// Decode base64 WAV, write to temp file, run transcription (stub or Whisper), persist segments, emit events.
#[tauri::command]
pub async fn process_audio_chunk(
    app_handle: AppHandle,
    meeting_id: String,
    base64_wav: String,
) -> Result<(), String> {
    let bytes = base64::Engine::decode(
        &base64::engine::general_purpose::STANDARD,
        base64_wav.trim(),
    )
    .map_err(|e| e.to_string())?;

    let temp_dir = app_handle.path().temp_dir().map_err(|e| e.to_string())?;
    let wav_path = temp_dir.join(format!("chunk_{}.wav", Uuid::new_v4()));
    fs::write(&wav_path, &bytes).map_err(|e| e.to_string())?;

    let segments = transcribe_wav(&wav_path).await;
    let _ = fs::remove_file(&wav_path);

    let db_path = get_db_path(&app_handle)?;
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| e.to_string())?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;

    for seg in segments {
        conn.execute(
            "INSERT INTO transcript_segments (meeting_id, start_ms, end_ms, text, speaker, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            rusqlite::params![
                &meeting_id,
                seg.start_ms,
                seg.end_ms,
                seg.text,
                seg.speaker.as_deref(),
                now
            ],
        )
        .map_err(|e| e.to_string())?;
        let id = conn.last_insert_rowid();
        let payload = TranscriptSegmentPayload {
            id,
            meeting_id: meeting_id.clone(),
            start_ms: seg.start_ms,
            end_ms: seg.end_ms,
            text: seg.text,
            speaker: seg.speaker,
        };
        let _ = app_handle.emit("transcript-segment", &payload);
    }

    Ok(())
}

struct Segment {
    start_ms: i64,
    end_ms: i64,
    text: String,
    speaker: Option<String>,
}

/// Stub: return placeholder until faster-whisper or whisper.cpp is wired. See next-steps.md.
async fn transcribe_wav(_path: &std::path::Path) -> Vec<Segment> {
    // TODO: spawn faster-whisper (Python) or call whisper.cpp; parse segments
    vec![Segment {
        start_ms: 0,
        end_ms: 0,
        text: "[Audio received. Configure Whisper for transcription — see next-steps.md.]"
            .to_string(),
        speaker: None,
    }]
}
