import React from 'react';
import { Link } from 'react-router-dom';
import { Bot, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const Footer: React.FC = () => {
  const { isAuthenticated } = useApp();

  return (
    <footer className="border-t border-white/10 bg-[#0E0C0A] text-[#E8D9C5]/80 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-2 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#FF6B2C] to-[#E55214] flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <span className="font-bold text-lg text-[#FFF8F0]">
                Twiggy <span className="text-[#FF6B2C]">Genie</span>
              </span>
            </div>
            <p className="text-sm text-[#E8D9C5]/70 max-w-md leading-relaxed">
              Your AI Assistant. Your Food. One Seamless Order. Built around an authenticated Model Context Protocol (MCP) backend and simulated demo ordering.
            </p>
            <div className="inline-flex items-center gap-2 text-xs px-3 py-1.5 rounded-full bg-[#26201C] border border-white/10 text-amber-300">
              <Bot className="w-3.5 h-3.5 text-[#FF6B2C]" />
              MCP-Ready • Sample/Demo Mode Active
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[#FFF8F0] uppercase tracking-wider mb-3">
              Platform
            </h3>
            <ul className="space-y-2 text-sm">
              <li><Link to="/restaurants" className="hover:text-[#FF6B2C] transition">Explore Restaurants</Link></li>
              <li><Link to="/assistant" className="hover:text-[#FF6B2C] transition">AI Assistant Demo</Link></li>
              {isAuthenticated ? (
                <>
                  <li><Link to="/orders" className="hover:text-[#FF6B2C] transition">Track Orders</Link></li>
                  <li><Link to="/profile" className="hover:text-[#FF6B2C] transition">Profile & Favorites</Link></li>
                </>
              ) : (
                <>
                  <li><Link to="/login" className="hover:text-[#FF6B2C] transition">Log In</Link></li>
                  <li><Link to="/signup" className="hover:text-[#FF6B2C] transition">Sign Up</Link></li>
                </>
              )}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[#FFF8F0] uppercase tracking-wider mb-3">
              Connect
            </h3>
            <ul className="space-y-2 text-sm">
              <li><Link to="/about" className="hover:text-[#FF6B2C] transition">About Twiggy Genie</Link></li>
              <li><Link to="/about#contact" className="hover:text-[#FF6B2C] transition">Contact Support</Link></li>
            </ul>
          </div>
        </div>

        <div className="border-t border-white/10 mt-10 pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-[#E8D9C5]/50 gap-3">
          <p>© {new Date().getFullYear()} Twiggy Genie. Built with React, TypeScript, Express & MCP SDK.</p>
          <p>Demo platform — simulated orders only.</p>
        </div>
      </div>
    </footer>
  );
};
