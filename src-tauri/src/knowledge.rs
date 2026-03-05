//! Knowledge bank: document upload, chunking, search, and RAG.

use serde::{Deserialize, Serialize};
use std::path::Path;
use tauri::AppHandle;

const CHUNK_SIZE: usize = 500;
const CHUNK_OVERLAP: usize = 50;

fn get_db_path(app_handle: &AppHandle) -> Result<std::path::PathBuf, String> {
    let app_dir = app_handle.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&app_dir).map_err(|e| e.to_string())?;
    Ok(app_dir.join("greenroom.db"))
}

fn extract_text(path: &Path) -> Result<String, String> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    if ext == "pdf" {
        let text = pdf_extract::extract_text_from_mem(&bytes).map_err(|e| e.to_string())?;
        Ok(text)
    } else {
        // txt, md, or other: treat as UTF-8
    let text = String::from_utf8(bytes).map_err(|e| e.to_string())?;
        Ok(text)
    }
}

fn chunk_text(text: &str) -> Vec<String> {
    let mut chunks = Vec::new();
    let mut start = 0;
    let chars: Vec<char> = text.chars().collect();
    while start < chars.len() {
        let end = (start + CHUNK_SIZE).min(chars.len());
        let chunk: String = chars[start..end].iter().collect();
        if !chunk.trim().is_empty() {
            chunks.push(chunk.trim().to_string());
        }
        if end >= chars.len() {
            break;
        }
        start += CHUNK_SIZE - CHUNK_OVERLAP;
    }
    if chunks.is_empty() && !text.trim().is_empty() {
        chunks.push(text.trim().to_string());
    }
    chunks
}

#[derive(Serialize, Deserialize)]
pub struct DocumentInfo {
    pub id: i64,
    pub path: String,
    pub kind: String,
    pub title: String,
    pub created_at: i64,
}

#[tauri::command]
pub fn upload_document(app_handle: AppHandle, path: String) -> Result<i64, String> {
    let path = Path::new(&path);
    if !path.exists() {
        return Err("File not found".to_string());
    }
    let text = extract_text(path)?;
    let chunks = chunk_text(&text);
    let kind = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("file")
        .to_string();
    let title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Untitled")
        .to_string();
    let path_str = path.to_string_lossy().to_string();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;

    let db_path = get_db_path(&app_handle)?;
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO documents (path, kind, title, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![&path_str, &kind, &title, now, now],
    )
    .map_err(|e| e.to_string())?;
    let document_id = conn.last_insert_rowid();

    for (i, content) in chunks.iter().enumerate() {
        conn.execute(
            "INSERT INTO document_chunks (document_id, chunk_index, content, created_at) VALUES (?1, ?2, ?3, ?4)",
            rusqlite::params![document_id, i as i32, content, now],
        )
        .map_err(|e| e.to_string())?;
    }

    Ok(document_id)
}

#[tauri::command]
pub fn list_documents(app_handle: AppHandle) -> Result<Vec<DocumentInfo>, String> {
    let db_path = get_db_path(&app_handle)?;
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id, path, kind, title, created_at FROM documents ORDER BY created_at DESC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(DocumentInfo {
                id: row.get(0)?,
                path: row.get(1)?,
                kind: row.get(2)?,
                title: row.get(3)?,
                created_at: row.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[derive(Serialize, Deserialize)]
pub struct ChunkHit {
    pub id: i64,
    pub document_id: i64,
    pub content: String,
}

#[tauri::command]
pub fn search_chunks(app_handle: AppHandle, query: String, limit: i32) -> Result<Vec<ChunkHit>, String> {
    let db_path = get_db_path(&app_handle)?;
    let conn = rusqlite::Connection::open(&db_path).map_err(|e| e.to_string())?;
    let like = format!("%{}%", query.replace('%', "\\%").replace('_', "\\_"));
    let limit = limit.clamp(1, 50);
    let mut stmt = conn
        .prepare(
            "SELECT id, document_id, content FROM document_chunks WHERE content LIKE ?1 ESCAPE '\\' LIMIT ?2",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(rusqlite::params![&like, limit], |row| {
            Ok(ChunkHit {
                id: row.get(0)?,
                document_id: row.get(1)?,
                content: row.get(2)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

/// RAG: retrieve relevant chunks then call LLM. Supports Ollama (local) or OpenAI. API key in env OPENAI_API_KEY for OpenAI.
#[tauri::command]
pub async fn ask_question(
    app_handle: AppHandle,
    question: String,
    openai_api_key: Option<String>,
) -> Result<String, String> {
    let chunks = search_chunks(app_handle.clone(), question.clone(), 5)?;
    let context: String = chunks
        .iter()
        .map(|c| c.content.as_str())
        .collect::<Vec<_>>()
        .join("\n\n---\n\n");
    let prompt = format!(
        "Use the following context to answer the question. If the context does not contain relevant information, say so.\n\nContext:\n{}\n\nQuestion: {}\n\nAnswer:",
        context, question
    );

    if let Some(key) = openai_api_key.or_else(|| std::env::var("OPENAI_API_KEY").ok()) {
        return call_openai(&prompt, &key).await;
    }
    // Fallback: try Ollama local
    call_ollama(&prompt).await
}

async fn call_ollama(prompt: &str) -> Result<String, String> {
    let client = reqwest::Client::new();
    let body = serde_json::json!({
        "model": "llama3.2",
        "prompt": prompt,
        "stream": false
    });
    let res = client
        .post("http://localhost:11434/api/generate")
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("Ollama error: {}", res.status()));
    }
    let json: serde_json::Value = res.json().await.map_err(|e| e.to_string())?;
    let response = json
        .get("response")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    Ok(response)
}

async fn call_openai(prompt: &str, api_key: &str) -> Result<String, String> {
    let client = reqwest::Client::new();
    let body = serde_json::json!({
        "model": "gpt-4o-mini",
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": 1024
    });
    let res = client
        .post("https://api.openai.com/v1/chat/completions")
        .bearer_auth(api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        return Err(format!("OpenAI error {}: {}", status, text));
    }
    let json: serde_json::Value = res.json().await.map_err(|e| e.to_string())?;
    let content = json
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        .unwrap_or("")
        .to_string();
    Ok(content)
}
