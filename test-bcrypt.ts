async function main() {
  const bcrypt = await import("bcryptjs")
  console.log('bcrypt keys:', Object.keys(bcrypt))
  console.log('bcrypt default keys:', Object.keys((bcrypt as any).default || {}))
  
  const hash = await ((bcrypt as any).hash || (bcrypt as any).default.hash)('password', 4)
  console.log('Hash success:', !!hash)
}

main()
