import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'

afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('requires Cognito email confirmation before a new account is treated as authenticated', async()=>{
  const fetchMock=vi.fn(async (input:RequestInfo|URL)=>{
    const url=String(input)
    if(url.endsWith('/api/auth/register')) return {ok:true,status:202,json:async()=>({confirmationRequired:true})} as Response
    if(url.endsWith('/api/auth/confirm')) return {ok:true,status:200,json:async()=>({confirmed:true})} as Response
    return {ok:true,status:200,json:async()=>({authenticated:false,user:null})} as Response
  })
  vi.stubGlobal('fetch',fetchMock)
  render(<App />)
  fireEvent.click(screen.getByRole('button',{name:/Guest access/}))
  const dialog=within(screen.getByRole('dialog'))
  fireEvent.click(dialog.getByRole('button',{name:'Register'}))
  fireEvent.change(dialog.getByLabelText('Name'),{target:{value:'Test Engineer'}})
  fireEvent.change(dialog.getByLabelText('Email'),{target:{value:'test@example.invalid'}})
  fireEvent.change(dialog.getByLabelText('Password'),{target:{value:'Test-Password123!'}})
  fireEvent.click(dialog.getByRole('button',{name:'Create account'}))
  await waitFor(()=>expect(dialog.getByText('Check your email for the confirmation code.')).toBeInTheDocument())
  fireEvent.change(dialog.getByLabelText('Confirmation code'),{target:{value:'123456'}})
  fireEvent.click(dialog.getByRole('button',{name:'Verify email'}))
  await waitFor(()=>expect(dialog.getByText('Email confirmed. Sign in with your password.')).toBeInTheDocument())
  expect(screen.getByRole('button',{name:/Guest access/})).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('/api/auth/confirm',expect.objectContaining({method:'POST',body:JSON.stringify({email:'test@example.invalid',code:'123456'})}))
})
