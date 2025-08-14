import React, { useEffect, useState, useRef } from 'react'
import { io } from 'socket.io-client'

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:4000'

function useAuth() {
  const [token, setToken] = useState(localStorage.getItem('token'))
  function saveToken(t) {
    localStorage.setItem('token', t)
    setToken(t)
  }
  function logout() {
    localStorage.removeItem('token')
    setToken(null)
  }
  return { token, saveToken, logout }
}

function Auth({ onLogin }) {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    setError('')
    try {
      const url = mode === 'login' ? '/api/auth/login' : '/api/auth/register'
      const body = mode === 'login' ? { email, password } : { email, password, displayName }
      const res = await fetch(API_BASE + url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')
      onLogin(data.token)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="card w-full max-w-md">
        <h1 className="text-2xl font-bold mb-4 text-center">Modern Dating App</h1>
        <div className="flex gap-2 mb-4">
          <button className={`button ${mode==='login'?'opacity-100':'opacity-70'}`} onClick={()=>setMode('login')}>Login</button>
          <button className={`button ${mode!=='login'?'opacity-100':'opacity-70'}`} onClick={()=>setMode('register')}>Register</button>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <input className="w-full p-3 rounded-xl border" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} />
          <input className="w-full p-3 rounded-xl border" placeholder="Password" type="password" value={password} onChange={e=>setPassword(e.target.value)} />
          {mode !== 'login' && (
            <input className="w-full p-3 rounded-xl border" placeholder="Display name" value={displayName} onChange={e=>setDisplayName(e.target.value)} />
          )}
          {error && <p className="text-red-600 text-sm">{error}</p>}
          <button className="button w-full">{mode==='login' ? 'Login' : 'Create account'}</button>
        </form>
      </div>
    </div>
  )
}

function ProfileEditor({ token, me, refresh }) {
  const [uploading, setUploading] = useState(false)
  const [form, setForm] = useState({
    display_name: me?.display_name || '',
    bio: me?.bio || '',
    age: me?.age || '',
    gender: me?.gender || 'other',
    interests: me?.interests || [],
    photo_url: me?.photo_url || '',
    location: me?.location || ''
  })
  useEffect(()=>{
    setForm({
      display_name: me?.display_name || '',
      bio: me?.bio || '',
      age: me?.age || '',
      gender: me?.gender || 'other',
      interests: me?.interests || [],
      photo_url: me?.photo_url || '',
      location: me?.location || ''
    })
  }, [me])

  async function save() {
    await fetch(API_BASE + '/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ ...form })
    })
    await refresh()
  }

  return (
    <div className="card">
      <h2 className="text-xl font-semibold mb-2">Your Profile</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-3">
          <input className="w-full p-3 rounded-xl border" placeholder="Display name" value={form.display_name} onChange={e=>setForm({...form, display_name: e.target.value})} />
          <input className="w-full p-3 rounded-xl border" placeholder="Age" type="number" value={form.age} onChange={e=>setForm({...form, age: Number(e.target.value)})} />
          <select className="w-full p-3 rounded-xl border" value={form.gender} onChange={e=>setForm({...form, gender: e.target.value})}>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="nonbinary">Non-binary</option>
            <option value="other">Other</option>
          </select>
          <input className="w-full p-3 rounded-xl border" placeholder="Location" value={form.location} onChange={e=>setForm({...form, location: e.target.value})} />
          <input className="w-full p-3 rounded-xl border" placeholder="Photo URL" value={form.photo_url} onChange={e=>setForm({...form, photo_url: e.target.value})} />
          <div className="flex items-center gap-2">
            <input type="file" accept="image/*" onChange={async (e)=>{
              const file = e.target.files?.[0]
              if (!file) return
              setUploading(true)
              try {
                const formData = new FormData()
                formData.append('file', file)
                const res = await fetch(API_BASE + '/api/upload/photo', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: formData })
                const data = await res.json()
                if (data.url) setForm({...form, photo_url: data.url})
              } finally {
                setUploading(false)
              }
            }} />
            {uploading && <span className="text-sm text-gray-500">Uploading...</span>}
          </div>
        </div>
        <div className="space-y-3">
          <textarea className="w-full p-3 rounded-xl border min-h-[120px]" placeholder="Bio" value={form.bio} onChange={e=>setForm({...form, bio: e.target.value})} />
          <input className="w-full p-3 rounded-xl border" placeholder="Interests (comma separated)" value={form.interests?.join(', ') || ''} onChange={e=>setForm({...form, interests: e.target.value.split(',').map(s=>s.trim()).filter(Boolean)})} />
          <button className="button" onClick={save}>Save</button>
        </div>
      </div>
    </div>
  )
}

function FeedCard({ p, onLike, onPass }) {
  return (
    <div className="card flex flex-col md:flex-row gap-4">
      <img src={p.photo_url} alt={p.display_name} className="w-full md:w-64 h-64 object-cover rounded-2xl" />
      <div className="flex-1">
        <h3 className="text-xl font-semibold">{p.display_name}, {p.age}</h3>
        <p className="text-gray-600">{p.bio}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {Array.isArray(p.interests) ? p.interests.map((i, idx)=>(
            <span key={idx} className="px-3 py-1 rounded-full bg-gray-100 border">{i}</span>
          )) : null}
        </div>
        <div className="mt-4 flex gap-2">
          <button className="button" onClick={onPass}>Pass</button>
          <button className="button" onClick={onLike}>Like</button>
        </div>
      </div>
    </div>
  )
}

function Matches({ token, openChat }) {
  const [matches, setMatches] = useState([])
  async function load() {
    const res = await fetch(API_BASE + '/api/matches', { headers: { Authorization: 'Bearer ' + token } })
    const data = await res.json()
    setMatches(data)
  }
  useEffect(()=>{ load() }, [token])

  return (
    <div className="card">
      <h2 className="text-xl font-semibold mb-3">Matches</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {matches.map(m => (
          <button key={m.match_id} onClick={()=>openChat(m.match_id)} className="text-left">
            <div className="bg-white border rounded-2xl p-3 hover:shadow">
              <img src={m.photo_url} className="w-full h-32 object-cover rounded-xl" />
              <div className="mt-2 font-medium">{m.display_name}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function Chat({ token, matchId, onClose }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')

  async function load() {
    const res = await fetch(API_BASE + '/api/messages/' + matchId, { headers: { Authorization: 'Bearer ' + token } })
    const data = await res.json()
    setMessages(data)
  }
  useEffect(()=>{ load(); const t = setInterval(load, 3000); return ()=>clearInterval(t) }, [token, matchId])

  async function send() {
    if (!text.trim()) return
    await fetch(API_BASE + '/api/messages/' + matchId, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ content: text })
    })
    setText('')
    await load()
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Chat</h2>
        <button className="button" onClick={onClose}>Close</button>
      </div>
      <div className="mt-3 max-h-80 overflow-auto space-y-2">
        {messages.map(m => (
          <div key={m.id} className="border rounded-xl p-2">
            <div className="text-xs text-gray-500">{new Date(m.created_at).toLocaleString()}</div>
            <div>{m.content}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <input className="flex-1 p-3 rounded-xl border" placeholder="Type a message..." value={text} onChange={e=>setText(e.target.value)} />
        <button className="button" onClick={send}>Send</button>
      </div>
    </div>
  )
}


export default function App() {
  const { token, saveToken, logout: baseLogout } = useAuth()
  const [me, setMe] = useState(null)
  const [feed, setFeed] = useState([])
  const [chatMatch, setChatMatch] = useState(null)
  const socketRef = useRef(null)

  function logout() {
    setMe(null)
    baseLogout()
  }

  async function fetchMe() {
    if (!token) return
    const res = await fetch(API_BASE + '/api/users/me', { headers: { Authorization: 'Bearer ' + token } })
    const data = await res.json()
    setMe(data)
  }
  async function loadFeed() {
    if (!token) return
    const res = await fetch(API_BASE + '/api/feed', { headers: { Authorization: 'Bearer ' + token } })
    const data = await res.json()
  setFeed(data.items || [])
  }

  useEffect(()=>{ fetchMe(); loadFeed() }, [token])

  useEffect(()=>{
    if (!token || !me) return
    if (!socketRef.current) {
      const s = io(API_BASE, { transports: ['websocket'] })
      socketRef.current = s
      s.on('connect', ()=>{
        s.emit('auth', me.id)
      })
      s.on('message:new', (msg)=>{
        if (msg.match_id === chatMatch) {
          // simple reload signal
          setChatMatch(prev => prev)
        }
      })
    } else {
      socketRef.current.emit('auth', me.id)
    }
  }, [token, me, chatMatch])

  async function swipe(target_user_id, liked) {
    await fetch(API_BASE + '/api/swipes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ target_user_id, liked })
    })
    await loadFeed()
  }

  if (!token) return <Auth onLogin={saveToken} />

  return (
    <div className="min-h-screen p-4 md:p-8 space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Modern Dating App</h1>
        <div className="flex items-center gap-3">
          <span className="text-gray-600">{me?.display_name || me?.email}</span>
          <button className="button" onClick={logout}>Logout</button>
        </div>
      </header>

      {chatMatch ? (
        <Chat token={token} matchId={chatMatch} onClose={()=>setChatMatch(null)} />
      ) : (
        <>
          <ProfileEditor token={token} me={me} refresh={fetchMe} />
          <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
            <div className="md:col-span-3 space-y-4">
              <h2 className="text-xl font-semibold">Discover</h2>
              {feed.length === 0 ? (
                <div className="card">No more profiles right now. Check back later!</div>
              ) : feed.map(p => (
                <FeedCard key={p.id} p={p} onLike={()=>swipe(p.id, true)} onPass={()=>swipe(p.id, false)} />
              ))}
            </div>
            <div className="md:col-span-2">
              <Matches token={token} openChat={(id)=>setChatMatch(id)} />
            </div>
          </div>
        </>
      )}
    </div>
  )
}
